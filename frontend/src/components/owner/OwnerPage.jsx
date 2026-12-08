import React from 'react';
import { Link } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PageLayout } from '../ui/PageLayout';
import { OWNER_PRIMARY_BTN } from './ownerStyles';

// Khung chung cho các trang chủ sân: tiêu đề là ô chọn cụm sân (dùng chung qua AppContext)
export const OwnerPage = ({ icon, eyebrow, description, actions, children }) => {
  const { ownerPitches, managedPitch, setManagedPitchId, pitchesLoading } = useApp();

  if (!managedPitch) {
    return (
      <PageLayout tone="amber" icon={icon} eyebrow={eyebrow} title="Góc Chủ Sân">
        <div className="text-center py-16 px-6 rounded-2xl bg-slate-900 border border-slate-800">
          <Building2 className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h2 className="text-sm font-bold text-white">
            {pitchesLoading ? 'Đang tải cụm sân...' : 'Bạn chưa có cụm sân nào đang hoạt động'}
          </h2>
          {!pitchesLoading && (
            <>
              <p className="text-xs text-slate-400 mt-1">Cụm sân chỉ hiển thị ở đây sau khi được Admin duyệt.</p>
              <Link to="/chu-san/cum-san" className={`${OWNER_PRIMARY_BTN} inline-flex mt-4`}>
                Đăng ký / xem trạng thái cụm sân
              </Link>
            </>
          )}
        </div>
      </PageLayout>
    );
  }

  const title =
    ownerPitches.length > 1 ? (
      <select
        value={managedPitch.id}
        onChange={(e) => setManagedPitchId(e.target.value)}
        aria-label="Chọn cụm sân"
        className="max-w-full bg-transparent border-b border-slate-700 focus:outline-none focus:border-amber-500 cursor-pointer"
      >
        {ownerPitches.map((p) => (
          <option key={p.id} value={p.id} className="bg-slate-900 text-base">
            {p.name}
          </option>
        ))}
      </select>
    ) : (
      managedPitch.name
    );

  return (
    <PageLayout
      tone="amber"
      icon={icon}
      eyebrow={eyebrow}
      title={title}
      description={description ?? `${managedPitch.address}, ${managedPitch.district}`}
      actions={actions}
    >
      {children}
    </PageLayout>
  );
};
