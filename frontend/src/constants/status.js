// Nhãn trạng thái dùng chung giữa nhiều trang. Để riêng file vì một file .jsx vừa export component
// vừa export hằng số thì Vite không Fast Refresh được (tải lại cả trang mỗi lần sửa).

export const TICKET_STATUS = {
  NEW: { text: 'Đã tiếp nhận', cls: 'bg-slate-800 text-slate-300' },
  IN_PROGRESS: { text: 'Đang xử lý', cls: 'bg-cyan-950 text-cyan-300 border border-cyan-800' },
  NEED_INFO: { text: 'Cần bổ sung thông tin', cls: 'bg-amber-950 text-amber-400 border border-amber-800' },
  RESOLVED: { text: 'Đã xử lý', cls: 'bg-emerald-950 text-emerald-400 border border-emerald-800' },
  CLOSED: { text: 'Đã đóng', cls: 'bg-slate-800 text-slate-400' },
};

export const TOURNAMENT_STATUS = {
  OPEN: { text: 'Đang nhận đăng ký', cls: 'bg-emerald-950 text-emerald-400 border border-emerald-800' },
  ONGOING: { text: 'Đang thi đấu', cls: 'bg-amber-950 text-amber-400 border border-amber-800' },
  FINISHED: { text: 'Đã kết thúc', cls: 'bg-slate-800 text-slate-300' },
  CANCELLED: { text: 'Đã hủy', cls: 'bg-rose-950 text-rose-400 border border-rose-800' },
};
const REGISTRATION_CLOSED = { text: 'Hết hạn đăng ký', cls: 'bg-slate-800 text-amber-300 border border-slate-700' };
// Giải vẫn OPEN cho tới khi BTC xếp lịch, nhưng quá hạn thì backend đã chặn đăng ký
export const tournamentStatus = (t) =>
  t.status === 'OPEN' && new Date(t.registration_deadline) <= new Date() ? REGISTRATION_CLOSED : TOURNAMENT_STATUS[t.status];
export const FORMAT_LABEL = { ROUND_ROBIN: 'Đá vòng tròn', KNOCKOUT: 'Loại trực tiếp' };
