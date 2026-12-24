const attendanceRepository = require('../../src/repositories/attendanceRepository');
const db = require('../../src/config/database');

jest.mock('../../src/config/database');

describe('attendanceRepository unit tests', () => {
  let mockClient;

  beforeEach(() => {
    mockClient = {
      query: jest.fn(),
      release: jest.fn()
    };
    db.getPool = jest.fn().mockReturnValue({
      connect: jest.fn().mockResolvedValue(mockClient)
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    console.error.mockRestore();
  });

  describe('getExpectedStudents', () => {
    it('should query students registered in attendances (INNER JOIN) for the given date', async () => {
      const mockRows = [{
        student_id: 1,
        first_name: 'Leo',
        last_name: 'Bianchi',
        scuola: 'Rodari',
        giorni_abbonamento: [],
        status: 'PLANNED',
        is_present: false,
        canteen_used: false,
        notes: '',
        already_registered: true
      }];
      db.query = jest.fn()
        .mockResolvedValueOnce({ rows: mockRows })
        .mockResolvedValueOnce({ rows: [] }) // delegates
        .mockResolvedValueOnce({ rows: [] }) // monthly presences
        .mockResolvedValueOnce({ rows: [] }); // monthly covered days

      const result = await attendanceRepository.getExpectedStudents('2026-10-22');

      expect(result.length).toBe(1);
      expect(result[0]).toEqual(expect.objectContaining({
        student_id: 1,
        first_name: 'Leo',
        status: 'PLANNED',
        is_present: false,
        canteen_used: false,
        already_registered: true,
        package_alert_state: 'OK'
      }));
      expect(db.query).toHaveBeenCalledTimes(4);
      expect(db.query).toHaveBeenNthCalledWith(1, expect.stringContaining('INNER JOIN attendances a'), ['2026-10-22']);
    });

    it('should throw if query fails', async () => {
      db.query = jest.fn().mockRejectedValue(new Error('Pool connection error'));

      await expect(attendanceRepository.getExpectedStudents('2026-10-22'))
        .rejects.toThrow('Pool connection error');
    });
  });

  describe('deleteAttendance', () => {
    it('should delete attendance and return deleted row when found', async () => {
      db.query = jest.fn().mockResolvedValue({ rows: [{ id: 'att-1' }], rowCount: 1 });

      const result = await attendanceRepository.deleteAttendance('stu-1', '2026-10-22');

      expect(result).toEqual({ id: 'att-1' });
      expect(db.query).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM attendances'), ['stu-1', '2026-10-22']);
    });

    it('should return null when attendance record does not exist', async () => {
      db.query = jest.fn().mockResolvedValue({ rows: [], rowCount: 0 });

      const result = await attendanceRepository.deleteAttendance('stu-1', '2026-10-22');

      expect(result).toBeNull();
    });

    it('should throw if delete query fails', async () => {
      db.query = jest.fn().mockRejectedValue(new Error('Delete error'));

      await expect(attendanceRepository.deleteAttendance('stu-1', '2026-10-22'))
        .rejects.toThrow('Delete error');
    });
  });

  describe('bulkUpsertAttendances', () => {
    it('should return empty array if attendancesList is empty or null', async () => {
      expect(await attendanceRepository.bulkUpsertAttendances(null)).toEqual([]);
      expect(await attendanceRepository.bulkUpsertAttendances([])).toEqual([]);
    });

    it('should upsert records inside transaction and return inserted rows', async () => {
      const records = [
        {
          student_id: '123e4567-e89b-12d3-a456-426614174000',
          date: '2026-10-22',
          is_present: true,
          is_absent_justified: false,
          canteen_used: true,
          is_extra: false
        }
      ];

      mockClient.query
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({ rows: [{ id: 10, student_id: records[0].student_id, date: '2026-10-22' }] }) // INSERT
        .mockResolvedValueOnce({}); // COMMIT

      const result = await attendanceRepository.bulkUpsertAttendances(records);

      expect(result.length).toBe(1);
      expect(mockClient.query).toHaveBeenCalledWith('BEGIN');
      expect(mockClient.query).toHaveBeenCalledWith('COMMIT');
      expect(mockClient.release).toHaveBeenCalled();
    });

    it('should rollback transaction and throw error on query failure', async () => {
      const records = [{ student_id: '123', date: '2026-10-22' }];
      mockClient.query
        .mockResolvedValueOnce({}) // BEGIN
        .mockRejectedValueOnce(new Error('Insert failed')); // INSERT error

      await expect(attendanceRepository.bulkUpsertAttendances(records))
        .rejects.toThrow('Insert failed');

      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
      expect(mockClient.release).toHaveBeenCalled();
    });
  });
});
