import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import axios from 'axios';
import AdminSidebar from './AdminSidebar';
import ClassManagementView from './ClassManagementView';
import ScheduleManagementView from './ScheduleManagementView';
import TeacherManagementView from './TeacherManagementView';
import StudentManagementView from './StudentManagementView';
import TuitionManagementView from './TuitionManagementView';
import AdminManagementView from './AdminManagementView';
import OverviewView from './OverviewView';
import { isSuperAdmin } from '../../utils/roles';

const AdminDashboard = ({ currentUser }) => {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('classes');
  const [dropoutAlerts, setDropoutAlerts] = useState([]);
  const superAdmin = isSuperAdmin(currentUser?.role);

  const fetchOverdueAlerts = async () => {
    try {
      const res = await axios.get('/api/users/tuition?status=UNPAID');
      setDropoutAlerts(res.data?.dropoutReviewInvoices || []);
    } catch (_err) {
      // ignore silent alert fetch error
    }
  };

  useEffect(() => {
    fetchOverdueAlerts();
  }, []);

  useEffect(() => {
    if (router.query.tab) {
      if (router.query.tab === 'admins' && !superAdmin) {
        setActiveTab('classes');
        return;
      }
      if (router.query.tab === 'invoices') {
        setActiveTab('tuition');
        return;
      }
      setActiveTab(router.query.tab);
    }
  }, [router.query.tab, superAdmin]);

  const handleTabChange = (tabId) => {
    if (tabId === 'admins' && !superAdmin) return;
    const normalized = tabId === 'invoices' ? 'tuition' : tabId;
    setActiveTab(normalized);
    router.push(`/?tab=${normalized}`, undefined, { shallow: true });
  };

  const renderActiveView = () => {
    switch (activeTab) {
      case 'classes':
        return <ClassManagementView />;
      case 'schedules':
        return <ScheduleManagementView />;
      case 'teachers':
        return <TeacherManagementView />;
      case 'students':
        return <StudentManagementView />;
      case 'tuition':
        return <TuitionManagementView onAlertsUpdated={fetchOverdueAlerts} />;
      case 'admins':
        return superAdmin ? (
          <AdminManagementView currentUser={currentUser} />
        ) : (
          <ClassManagementView />
        );
      case 'overview':
      default:
        return <OverviewView currentUser={currentUser} setActiveTab={handleTabChange} />;
    }
  };

  return (
    <div className="container-fluid py-4 px-4">
      {/* Cảnh báo khẩn cấp cho Admin khi có học sinh quá hạn học phí > 3 ngày */}
      {dropoutAlerts.length > 0 && activeTab !== 'tuition' && (
        <div className="alert alert-danger border-danger rounded-1 d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 py-2 px-3">
          <div className="small">
            <strong>⚠️ Nhắc nhở Admin:</strong> Có{' '}
            <strong>{dropoutAlerts.length} hóa đơn học phí đã quá hạn trên 3 ngày</strong>{' '}
            (đã tự động khóa đóng tiền). Đề nghị Admin xem xét{' '}
            <strong>cho học sinh nghỉ học hoặc gia hạn</strong>:{' '}
            {dropoutAlerts
              .slice(0, 3)
              .map(
                (inv) =>
                  `${inv.student?.studentName || inv.studentId} (quá ${inv.overdueInfo?.overdueDays} ngày)`
              )
              .join(', ')}
            {dropoutAlerts.length > 3 ? ` và ${dropoutAlerts.length - 3} trường hợp khác...` : ''}
          </div>
          <button
            type="button"
            onClick={() => handleTabChange('tuition')}
            className="btn btn-danger btn-sm rounded-1 text-nowrap"
          >
            Xem xét ngay →
          </button>
        </div>
      )}

      <div className="row g-4">
        <div className="col-12 col-md-3 col-xl-2">
          <AdminSidebar
            activeTab={activeTab}
            setActiveTab={handleTabChange}
            currentUser={currentUser}
            lockedOverdueCount={dropoutAlerts.length}
          />
        </div>

        <div className="col-12 col-md-9 col-xl-10">
          {renderActiveView()}
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
