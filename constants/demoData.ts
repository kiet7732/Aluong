import { Job } from '../types/job';
import { getTodayIso, monthDateIso, shiftDateIso } from '../utils/formatters';

/**
 * Generates a rich, realistic Vietnamese demo dataset anchored to today's date
 * so Dashboard KPIs, Calendar markers, and 6-month Income charts are immediately populated.
 * Lives strictly in memory — never persisted to SQLite, AsyncStorage, or Firestore.
 */
export function buildDemoJobs(): Job[] {
  const today = getTodayIso();
  const now = Date.now();

  const items: Omit<Job, 'id' | 'createdAt' | 'updatedAt' | 'syncStatus'>[] = [
    // 1. Sắp tới / Đang chạy (UNPAID)
    {
      jobName: 'PB kênh chợ',
      startDate: shiftDateIso(today, 1),
      endDate: shiftDateIso(today, 4),
      shifts: [
        { shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' },
        { shiftName: 'Ca Chiều', timeRange: '15:00 - 21:00' },
      ],
      payPerShift: 180_000,
      packageAmount: 0,
      totalDays: 4,
      dailyTotal: 360_000,
      grandTotal: 1_440_000,
      isPackageSalary: false,
      status: 'UNPAID',
      note: 'Địa điểm: Chợ Thủ Dầu Một, Bình Dương • Có mặt trước 15p nhận áo đồng phục',
    },
    {
      jobName: 'Helper kênh chợ',
      startDate: shiftDateIso(today, 0),
      endDate: shiftDateIso(today, 0),
      shifts: [{ shiftName: 'Ca Chiều', timeRange: '12:00 - 16:00' }],
      payPerShift: 300_000,
      packageAmount: 0,
      totalDays: 1,
      dailyTotal: 300_000,
      grandTotal: 300_000,
      isPackageSalary: false,
      status: 'UNPAID',
      note: 'Địa điểm: Chợ Bến Thành, Q1 • Hỗ trợ setup gian hàng & phát mẫu dùng thử',
    },
    {
      jobName: 'Phục vụ tiệc cưới',
      startDate: shiftDateIso(today, 5),
      endDate: shiftDateIso(today, 5),
      shifts: [{ shiftName: 'Ca Tối', timeRange: '17:00 - 22:00' }],
      payPerShift: 250_000,
      packageAmount: 0,
      totalDays: 1,
      dailyTotal: 250_000,
      grandTotal: 250_000,
      isPackageSalary: false,
      status: 'UNPAID',
      note: 'Địa điểm: Sảnh Diamond, Q3 • Quần tây đen, giày đen, bao ăn tối',
    },
    {
      jobName: 'Kho đóng gói Shopee',
      startDate: shiftDateIso(today, 2),
      endDate: shiftDateIso(today, 4),
      shifts: [{ shiftName: 'Ca Tối', timeRange: '18:00 - 22:00' }],
      payPerShift: 170_000,
      packageAmount: 0,
      totalDays: 3,
      dailyTotal: 170_000,
      grandTotal: 510_000,
      isPackageSalary: false,
      status: 'UNPAID',
      note: 'Địa điểm: Kho Sóng Thần, Bình Dương • 35.000đ/h × 4h • Thưởng/Phạt: +30.000đ phụ cấp xăng xe',
    },

    // 2. Đã làm gần đây — Chờ nhận lương (UNPAID)
    {
      jobName: 'Hỗ trợ sự kiện khai trương',
      startDate: shiftDateIso(today, -6),
      endDate: shiftDateIso(today, -3),
      shifts: [{ shiftName: 'Ca Sáng', timeRange: '07:00 - 11:00' }],
      payPerShift: 150_000,
      packageAmount: 0,
      totalDays: 4,
      dailyTotal: 150_000,
      grandTotal: 600_000,
      isPackageSalary: false,
      status: 'UNPAID',
      note: 'Địa điểm: AEON Mall Bình Dương • Mang giày đen, sảnh A',
    },
    {
      jobName: 'Sampling siêu thị cuối tuần',
      startDate: shiftDateIso(today, -8),
      endDate: shiftDateIso(today, -7),
      shifts: [
        { shiftName: 'Ca Sáng', timeRange: '08:00 - 12:00' },
        { shiftName: 'Ca Chiều', timeRange: '14:00 - 18:00' },
      ],
      payPerShift: 0,
      packageAmount: 950_000,
      totalDays: 2,
      dailyTotal: 475_000,
      grandTotal: 950_000,
      isPackageSalary: true,
      status: 'UNPAID',
      note: 'Địa điểm: Lotte Mart Q7 • Lương trọn gói 2 ngày, hẹn chuyển khoản cuối tháng',
    },

    // 3. Tháng hiện tại — Đã nhận lương (PAID)
    {
      jobName: 'Sự kiện Roadshow',
      startDate: monthDateIso(today, 0, 5),
      endDate: monthDateIso(today, 0, 8),
      shifts: [
        { shiftName: 'Ca Sáng', timeRange: '08:00 - 12:00' },
        { shiftName: 'Ca Chiều', timeRange: '14:00 - 18:00' },
      ],
      payPerShift: 200_000,
      packageAmount: 0,
      totalDays: 4,
      dailyTotal: 400_000,
      grandTotal: 1_600_000,
      isPackageSalary: false,
      status: 'PAID',
      note: 'Địa điểm: Trung tâm TP.HCM • Đã nhận chuyển khoản VCB',
    },
    {
      jobName: 'PG Siêu thị cuối tuần',
      startDate: monthDateIso(today, 0, 1),
      endDate: monthDateIso(today, 0, 2),
      shifts: [
        { shiftName: 'Ca Sáng', timeRange: '08:00 - 12:00' },
        { shiftName: 'Ca Chiều', timeRange: '15:00 - 19:00' },
      ],
      payPerShift: 140_000,
      packageAmount: 0,
      totalDays: 2,
      dailyTotal: 280_000,
      grandTotal: 560_000,
      isPackageSalary: false,
      status: 'PAID',
      note: 'Địa điểm: Co.opmart Bình Dương • Đã nhận qua ví MoMo',
    },
    {
      jobName: 'Pha chế quán cà phê',
      startDate: monthDateIso(today, 0, 10),
      endDate: monthDateIso(today, 0, 12),
      shifts: [{ shiftName: 'Ca Sáng', timeRange: '07:00 - 11:30' }],
      payPerShift: 160_000,
      packageAmount: 0,
      totalDays: 3,
      dailyTotal: 160_000,
      grandTotal: 480_000,
      isPackageSalary: false,
      status: 'PAID',
      note: 'Địa điểm: Thủ Dầu Một • Đã thanh toán tiền mặt cuối ca',
    },

    // 4. Các tháng trước — Đã nhận lương (PAID, giúp biểu đồ 6 tháng đầy đủ)
    {
      jobName: 'Trợ giảng tiếng Anh',
      startDate: monthDateIso(today, -1, 10),
      endDate: monthDateIso(today, -1, 21),
      shifts: [{ shiftName: 'Ca Tối', timeRange: '18:00 - 21:00' }],
      payPerShift: 325_000,
      packageAmount: 0,
      totalDays: 12,
      dailyTotal: 325_000,
      grandTotal: 3_900_000,
      isPackageSalary: false,
      status: 'PAID',
      note: 'Địa điểm: Trung tâm Anh ngữ Q10 • Đã nhận chuyển khoản MBBank',
    },
    {
      jobName: 'Chạy sự kiện lễ hội cuối tuần',
      startDate: monthDateIso(today, -2, 14),
      endDate: monthDateIso(today, -2, 17),
      shifts: [
        { shiftName: 'Ca Chiều', timeRange: '13:30 - 17:30' },
        { shiftName: 'Ca Tối', timeRange: '18:00 - 22:00' },
      ],
      payPerShift: 0,
      packageAmount: 2_800_000,
      totalDays: 4,
      dailyTotal: 700_000,
      grandTotal: 2_800_000,
      isPackageSalary: true,
      status: 'PAID',
      note: 'Địa điểm: Phố đi bộ Nguyễn Huệ • Trọn gói 4 ngày + thưởng nóng 200k',
    },
    {
      jobName: 'Phân loại hàng kho Tân Bình',
      startDate: monthDateIso(today, -3, 6),
      endDate: monthDateIso(today, -3, 15),
      shifts: [{ shiftName: 'Ca Chiều', timeRange: '13:00 - 17:30' }],
      payPerShift: 220_000,
      packageAmount: 0,
      totalDays: 10,
      dailyTotal: 220_000,
      grandTotal: 2_200_000,
      isPackageSalary: false,
      status: 'PAID',
      note: 'Địa điểm: Kho Tân Bình, TP.HCM • Đã chuyển khoản đủ',
    },
  ];

  return items.map((item, idx) => ({
    ...item,
    id: `demo-job-${idx + 1}`,
    createdAt: new Date(now - (items.length - idx) * 3_600_000).toISOString(),
    updatedAt: now - (items.length - idx) * 60_000,
    syncStatus: 'SYNCED',
  }));
}
