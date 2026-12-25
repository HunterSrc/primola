const attendanceController = require('../../src/controllers/attendanceController');
const attendanceRepository = require('../../src/repositories/attendanceRepository');

jest.mock('../../src/repositories/attendanceRepository');

describe('attendanceController unit tests', () => {
  let mockReq;
  let mockRes;
  let nextFn;

  beforeEach(() => {
    mockReq = {
      query: {},
      body: {}
    };
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };
    nextFn = jest.fn();
  });

  describe('getExpected', () => {
    it('should return 400 if date query param is missing', async () => {
      await attendanceController.getExpected(mockReq, mockRes, nextFn);
      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith(expect.objectContaining({
        error: "Parametro 'date' mancante o formato non valido (richiesto YYYY-MM-DD)."
      }));
    });

    it('should return 400 if date format is invalid', async () => {
      mockReq.query.date = 'invalid-date';
      await attendanceController.getExpected(mockReq, mockRes, nextFn);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('should return 200 with { has_shift: true, records } on valid date for ADMIN/OFFICE', async () => {
      mockReq.query.date = '2026-10-22';
      mockReq.user = { id: 'admin-1', groups: ['ADMIN'] };
      const expected = [{ student_id: 1, name: 'Student 1' }];
      attendanceRepository.getExpectedStudents.mockResolvedValue(expected);

      await attendanceController.getExpected(mockReq, mockRes, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        data: { has_shift: true, records: expected },
        error: null
      });
    });

    it('should return { has_shift: false, records: [] } when TEACHER has no shift on date', async () => {
      mockReq.query.date = '2027-01-12';
      mockReq.user = { id: 'teacher-1', groups: ['TEACHER'] };
      attendanceRepository.hasTeacherShiftOnDate.mockResolvedValue(false);

      await attendanceController.getExpected(mockReq, mockRes, nextFn);

      expect(attendanceRepository.hasTeacherShiftOnDate).toHaveBeenCalledWith('teacher-1', '2027-01-12');
      expect(attendanceRepository.getExpectedStudents).not.toHaveBeenCalled();
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        data: { has_shift: false, records: [] },
        error: null
      });
    });

    it('should normalize NO_PACKAGE to OK and strip Euro fields when TEACHER has shift', async () => {
      mockReq.query.date = '2027-01-12';
      mockReq.user = { id: 'teacher-1', groups: ['TEACHER'] };
      attendanceRepository.hasTeacherShiftOnDate.mockResolvedValue(true);
      attendanceRepository.getExpectedStudents.mockResolvedValue([
        {
          student_id: 's1',
          package_alert_state: 'NO_PACKAGE',
          amount_paid: 120
        },
        {
          student_id: 's2',
          package_alert_state: 'OVER_PACKAGE'
        }
      ]);

      await attendanceController.getExpected(mockReq, mockRes, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      const payload = mockRes.json.mock.calls[0][0];
      expect(payload.data.has_shift).toBe(true);
      expect(payload.data.records[0].package_alert_state).toBe('OK');
      expect(payload.data.records[0].amount_paid).toBeUndefined();
      expect(payload.data.records[1].package_alert_state).toBe('OVER_PACKAGE');
    });

    it('should call next(err) when repository throws', async () => {
      mockReq.query.date = '2026-10-22';
      const err = new Error('Query error');
      attendanceRepository.getExpectedStudents.mockRejectedValue(err);

      await attendanceController.getExpected(mockReq, mockRes, nextFn);
      expect(nextFn).toHaveBeenCalledWith(err);
    });
  });

  describe('bulkUpsert', () => {
    it('should return 400 if body is not an array or empty', async () => {
      mockReq.body = {};
      await attendanceController.bulkUpsert(mockReq, mockRes, nextFn);
      expect(mockRes.status).toHaveBeenCalledWith(400);

      mockReq.body = [];
      await attendanceController.bulkUpsert(mockReq, mockRes, nextFn);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('should return 200 with result message when bulk upsert succeeds', async () => {
      const records = [{ student_id: 1, date: '2026-10-22', is_present: true }];
      mockReq.body = records;
      attendanceRepository.bulkUpsertAttendances.mockResolvedValue(records);

      await attendanceController.bulkUpsert(mockReq, mockRes, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        data: {
          message: '1 presenze elaborate (inserite o aggiornate).',
          records: records
        },
        error: null
      });
    });

    it('should return 403 when TEACHER has no shift on date in bulkUpsert', async () => {
      mockReq.user = { id: 'teacher-1', groups: ['TEACHER'] };
      mockReq.body = [
        { student_id: 1, date: '2027-01-12', status: 'PRESENT', canteen_used: true }
      ];
      attendanceRepository.hasTeacherShiftOnDate.mockResolvedValue(false);

      await attendanceController.bulkUpsert(mockReq, mockRes, nextFn);

      expect(mockRes.status).toHaveBeenCalledWith(403);
      expect(attendanceRepository.bulkUpsertAttendances).not.toHaveBeenCalled();
    });

    it('should allow on-shift TEACHER to update both status and canteen_used on existing rows', async () => {
      mockReq.user = { id: 'teacher-1', groups: ['TEACHER'] };
      mockReq.body = [
        { student_id: 1, date: '2027-01-12', status: 'PRESENT', canteen_used: true }
      ];
      attendanceRepository.hasTeacherShiftOnDate.mockResolvedValue(true);
      attendanceRepository.getExpectedStudents.mockResolvedValue([
        { student_id: 1, status: 'PLANNED', is_present: false, canteen_used: false }
      ]);
      attendanceRepository.bulkUpsertAttendances.mockImplementation(async (list) => list);

      await attendanceController.bulkUpsert(mockReq, mockRes, nextFn);

      expect(attendanceRepository.bulkUpsertAttendances).toHaveBeenCalledWith([
        expect.objectContaining({
          student_id: 1,
          date: '2027-01-12',
          status: 'PRESENT',
          is_present: true,
          canteen_used: true
        })
      ]);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    it('should force is_present=false and canteen_used=false when status is ABSENT or PLANNED', async () => {
      mockReq.user = { id: 'admin-1', groups: ['ADMIN'] };
      mockReq.body = [
        { student_id: 1, date: '2027-01-12', status: 'ABSENT', is_present: true, canteen_used: true },
        { student_id: 2, date: '2027-01-12', status: 'PLANNED', is_present: true, canteen_used: true }
      ];
      attendanceRepository.bulkUpsertAttendances.mockImplementation(async (list) => list);

      await attendanceController.bulkUpsert(mockReq, mockRes, nextFn);

      expect(attendanceRepository.bulkUpsertAttendances).toHaveBeenCalledWith([
        expect.objectContaining({
          student_id: 1,
          status: 'ABSENT',
          is_present: false,
          canteen_used: false
        }),
        expect.objectContaining({
          student_id: 2,
          status: 'PLANNED',
          is_present: false,
          canteen_used: false
        })
      ]);
      expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    it('should call next(err) if bulkUpsertAttendances rejects', async () => {
      mockReq.body = [{ student_id: 1 }];
      const err = new Error('Upsert error');
      attendanceRepository.bulkUpsertAttendances.mockRejectedValue(err);

      await attendanceController.bulkUpsert(mockReq, mockRes, nextFn);
      expect(nextFn).toHaveBeenCalledWith(err);
    });
  });

  describe('removeAttendance', () => {
    it('should return 400 if date param is invalid', async () => {
      mockReq.params = { date: 'bad-date', studentId: 's1' };
      await attendanceController.removeAttendance(mockReq, mockRes, nextFn);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('should return 400 if studentId param is missing', async () => {
      mockReq.params = { date: '2026-10-22' };
      await attendanceController.removeAttendance(mockReq, mockRes, nextFn);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('should return 200 when attendance is deleted', async () => {
      mockReq.params = { date: '2026-10-22', studentId: 's1' };
      attendanceRepository.deleteAttendance.mockResolvedValue({ id: 'att-1' });

      await attendanceController.removeAttendance(mockReq, mockRes, nextFn);

      expect(attendanceRepository.deleteAttendance).toHaveBeenCalledWith('s1', '2026-10-22');
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        data: expect.objectContaining({ removed: true }),
        error: null
      });
    });

    it('should call next(err) if deleteAttendance rejects', async () => {
      mockReq.params = { date: '2026-10-22', studentId: 's1' };
      const err = new Error('Delete failed');
      attendanceRepository.deleteAttendance.mockRejectedValue(err);

      await attendanceController.removeAttendance(mockReq, mockRes, nextFn);
      expect(nextFn).toHaveBeenCalledWith(err);
    });
  });

  describe('getUnconfirmed', () => {
    it('should return 400 if year or month is invalid', async () => {
      mockReq.query = { year: '2026', month: '13' };
      await attendanceController.getUnconfirmed(mockReq, mockRes, nextFn);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it('should return 200 with unconfirmed dates for valid year and month', async () => {
      mockReq.query = { year: '2026', month: '11' };
      const fakeDates = [{ date: '2026-11-19', unconfirmed_count: 2, teachers: [] }];
      attendanceRepository.getUnconfirmedDates.mockResolvedValue(fakeDates);

      await attendanceController.getUnconfirmed(mockReq, mockRes, nextFn);

      expect(attendanceRepository.getUnconfirmedDates).toHaveBeenCalledWith({ year: 2026, month: 11 });
      expect(mockRes.status).toHaveBeenCalledWith(200);
      expect(mockRes.json).toHaveBeenCalledWith({
        success: true,
        data: { year: 2026, month: 11, dates: fakeDates },
        error: null
      });
    });

    it('should call next(err) if getUnconfirmedDates rejects', async () => {
      mockReq.query = { year: '2026', month: '11' };
      const err = new Error('DB error');
      attendanceRepository.getUnconfirmedDates.mockRejectedValue(err);

      await attendanceController.getUnconfirmed(mockReq, mockRes, nextFn);
      expect(nextFn).toHaveBeenCalledWith(err);
    });
  });
});
