// Trạng thái đơn và class nút/ô nhập dùng chung cho các trang chủ sân. Tách khỏi OwnerPage.jsx để
// file component chỉ export component (Vite mới Fast Refresh được).

export const BOOKING_STATUS = {
  HELD: { text: 'Giữ chỗ · chưa báo cọc', cls: 'bg-amber-950 text-amber-400 border border-amber-800' },
  PENDING_VERIFY: {
    text: 'Khách báo đã chuyển cọc',
    cls: 'bg-violet-950 text-violet-300 border border-violet-800',
  },
  CONFIRMED: { text: 'Đã xác nhận', cls: 'bg-emerald-950 text-emerald-400 border border-emerald-800' },
  COMPLETED: { text: 'Đã đá xong', cls: 'bg-slate-800 text-slate-300' },
  CANCELLED_EXPIRED: { text: 'Hết hạn giữ chỗ', cls: 'bg-slate-800 text-slate-400' },
  CANCELLED_BY_USER: { text: 'Khách đã hủy', cls: 'bg-rose-950 text-rose-400 border border-rose-800' },
  CANCELLED_BY_OWNER: { text: 'Đã từ chối', cls: 'bg-rose-950 text-rose-400 border border-rose-800' },
  REFUNDED: { text: 'Đã hoàn cọc', cls: 'bg-cyan-950 text-cyan-300 border border-cyan-800' },
};

export const TODO_STATUSES = ['HELD', 'PENDING_VERIFY'];

export const statusOf = (status) => BOOKING_STATUS[status] || { text: status, cls: 'bg-slate-800 text-slate-300' };

export const OWNER_INPUT =
  'w-full h-10 px-3 rounded-xl border border-slate-700 bg-slate-800 text-white focus:outline-none focus:border-amber-500';
export const OWNER_PRIMARY_BTN =
  'py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-xs cursor-pointer transition-colors';
export const OWNER_SECONDARY_BTN =
  'py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs cursor-pointer transition-colors';
