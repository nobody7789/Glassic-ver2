import React from 'react';
import { isSuperAdmin } from '../../utils/roles';

const AdminSidebar = ({ activeTab, setActiveTab, currentUser, lockedOverdueCount = 0 }) => {
  const menuItems = [
    { id: 'classes', label: 'Lớp học' },
    { id: 'schedules', label: 'Lịch học' },
    { id: 'teachers', label: 'Giáo viên' },
    { id: 'students', label: 'Học sinh' },
    { id: 'tuition', label: 'Học phí (Blockchain)', badge: lockedOverdueCount },
    ...(isSuperAdmin(currentUser?.role) ? [{ id: 'admins', label: 'Quản trị viên' }] : []),
    { id: 'overview', label: 'Tổng quan' }
  ];

  return (
    <div className="card border rounded-1 bg-white">
      <div className="p-3 border-bottom">
        <div
          className="text-uppercase text-secondary fw-semibold"
          style={{ fontSize: '11px', letterSpacing: '0.75px' }}
        >
          Danh Mục Quản Trị
        </div>
      </div>

      <div className="p-2 d-flex flex-column gap-1">
        {menuItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              type="button"
              className={`btn text-start w-100 px-3 py-2 rounded-1 border-0 d-flex align-items-center justify-content-between ${
                isActive
                  ? 'bg-dark text-white fw-semibold'
                  : 'text-dark bg-transparent'
              }`}
              style={{
                fontSize: '14px',
                transition: 'background-color 0.1s ease',
              }}
            >
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="badge text-bg-danger rounded-pill">{item.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="p-3 border-top mt-auto">
        <div className="text-secondary small" style={{ fontSize: '12px' }}>
          Cấp quyền:{' '}
          <span className="text-dark fw-semibold font-monospace">
            {currentUser?.role || 'ADMIN'}
          </span>
        </div>
      </div>
    </div>
  );
};

export default AdminSidebar;
