import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import axios from 'axios';
import StudentSidebar from './StudentSidebar';
import StudentScheduleView from './StudentScheduleView';
import StudentOverviewView from './StudentOverviewView';
import StudentClassView from './StudentClassView';
import StudentAttendanceView from './StudentAttendanceView';
import StudentGradesView from './StudentGradesView';
import StudentPostsView from './StudentPostsView';
import StudentTuitionView from './StudentTuitionView';
import StudentProfileView from './StudentProfileView';
import { formatVnd } from '../../utils/web3';

const StudentDashboard = ({ currentUser }) => {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('overview');
  const [studentData, setStudentData] = useState(null);
  const [selectedClassId, setSelectedClassId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Nhắc nhở học phí quá hạn (hiển thị popup ngay lúc vừa vào nếu quá hạn >= 2 ngày)
  const [overdueSummary, setOverdueSummary] = useState(null);
  const [showOverdueModal, setShowOverdueModal] = useState(false);

  const fetchStudentData = async () => {
    try {
      setLoading(true);
      const [profileRes, tuitionRes] = await Promise.all([
        axios.get('/api/users/students/me'),
        axios.get('/api/users/tuition/my').catch(() => null),
      ]);

      setStudentData(profileRes.data);
      if (profileRes.data?.activeClasses?.length > 0 && !selectedClassId) {
        setSelectedClassId(profileRes.data.activeClasses[0].classId);
      }

      if (tuitionRes?.data?.overdueSummary) {
        setOverdueSummary(tuitionRes.data.overdueSummary);
        if (tuitionRes.data.overdueSummary.showLoginReminderModal) {
          setShowOverdueModal(true);
        }
      }

      setError(null);
    } catch (err) {
      console.error('Lỗi khi tải dữ liệu học sinh:', err);
      setError('Không thể tải thông tin hồ sơ học sinh. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudentData();
  }, []);

  useEffect(() => {
    if (router.query.tab) {
      const t = router.query.tab === 'billing' ? 'tuition' : router.query.tab;
      setActiveTab(t);
    }
  }, [router.query.tab]);

  const handleTabChange = (tabId) => {
    const normalized = tabId === 'billing' ? 'tuition' : tabId;
    setActiveTab(normalized);
    router.push(`/?tab=${normalized}`, undefined, { shallow: true });
  };

  const handleProfileUpdated = (updatedStudent) => {
    setStudentData((prev) => ({
      ...prev,
      student: {
        ...prev.student,
        ...updatedStudent,
      },
    }));
  };

  const activeClasses =
    studentData?.activeClasses ||
    (studentData?.activeClass ? [studentData.activeClass] : []);
  const currentClass =
    activeClasses.find((c) => c.classId === selectedClassId) ||
    activeClasses[0] ||
    null;

  const overdueBadgeCount =
    (overdueSummary?.overdue1Invoices?.length || 0) +
    (overdueSummary?.urgentInvoices?.length || 0) +
    (overdueSummary?.lockedInvoices?.length || 0);

  const renderActiveView = () => {
    if (loading) {
      return (
        <div className="card border rounded-1 p-5 bg-white text-center">
          <div className="spinner-border spinner-border-sm text-secondary me-2" role="status" />
          <span className="text-secondary small">Đang đồng bộ dữ liệu học sinh...</span>
        </div>
      );
    }

    if (error) {
      return (
        <div className="card border rounded-1 p-4 bg-white text-center">
          <div className="text-danger small mb-2">Đã xảy ra lỗi</div>
          <h5 className="fw-bold text-dark">{error}</h5>
          <button
            onClick={fetchStudentData}
            className="btn btn-outline-secondary btn-sm rounded-1 px-3 mt-2"
          >
            Thử lại
          </button>
        </div>
      );
    }

    switch (activeTab) {
      case 'schedule':
        return <StudentScheduleView activeClass={currentClass} />;
      case 'my-class':
        return (
          <StudentClassView
            activeClass={currentClass}
            currentStudentId={studentData?.student?.studentId}
          />
        );
      case 'attendance':
        return <StudentAttendanceView attendance={studentData?.attendance} />;
      case 'grades':
        return <StudentGradesView activeClass={currentClass} />;
      case 'posts':
        return (
          <StudentPostsView
            activeClass={currentClass}
            activeClasses={activeClasses}
          />
        );
      case 'tuition':
        return <StudentTuitionView />;
      case 'profile':
        return (
          <StudentProfileView
            student={studentData?.student}
            onProfileUpdated={handleProfileUpdated}
          />
        );
      case 'overview':
      default:
        return (
          <StudentOverviewView
            student={studentData?.student}
            activeClass={currentClass}
            attendance={studentData?.attendance}
            setActiveTab={handleTabChange}
          />
        );
    }
  };

  return (
    <div className="container-fluid py-4 px-4">
      {/* Popup nhắc nhở hiển thị ngay lúc vừa vào khi quá hạn học phí >= 2 ngày */}
      {showOverdueModal && overdueSummary && (
        <div
          className="modal d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 1055 }}
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content rounded-1 border-danger">
              <div className="modal-header bg-danger text-white py-2 px-3">
                <h6 className="modal-title fw-bold mb-0">
                  {overdueSummary.hasOverdue3Days
                    ? '🔒 Cảnh Báo Nghiêm Trọng: Học Phí Quá Hạn Trên 3 Ngày'
                    : '⚠️ Nhắc Nhở Khẩn Cấp: Học Phí Đã Quá Hạn Trên 2 Ngày'}
                </h6>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setShowOverdueModal(false)}
                />
              </div>
              <div className="modal-body small">
                {overdueSummary.hasOverdue3Days ? (
                  <p className="text-danger fw-semibold mb-2">
                    Bạn có hóa đơn học phí đã quá hạn hơn 3 ngày. Hệ thống đã{' '}
                    <u>khóa chức năng đóng tiền</u> và gửi cảnh báo đến Quản trị viên
                    để xem xét việc tiếp tục theo học. Vui lòng liên hệ Admin ngay!
                  </p>
                ) : (
                  <p className="text-dark mb-2">
                    Bạn có hóa đơn học phí đã <strong>quá hạn trên 2 ngày</strong>. Vui
                    lòng thanh toán ngay qua MetaMask — nếu quá 3 ngày hệ thống sẽ khóa
                    đóng tiền và báo Admin xem xét cho nghỉ học.
                  </p>
                )}

                <div className="d-flex flex-column gap-2 mt-2">
                  {[
                    ...(overdueSummary.lockedInvoices || []),
                    ...(overdueSummary.urgentInvoices || []),
                  ].map((inv) => (
                    <div
                      key={inv.invoiceCode}
                      className="border border-danger-subtle bg-danger-subtle rounded-1 p-2 px-3"
                    >
                      <div className="d-flex justify-content-between align-items-center">
                        <strong>{inv.title}</strong>
                        <span className="badge text-bg-danger rounded-1">
                          Quá hạn {inv.overdueInfo?.overdueDays} ngày
                        </span>
                      </div>
                      <div className="text-secondary mt-1" style={{ fontSize: '12px' }}>
                        Mã: <code>{inv.invoiceCode}</code> • Số tiền:{' '}
                        <strong>{formatVnd(inv.amountVnd)}</strong> ({inv.amountEth} ETH)
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="modal-footer py-2 px-3">
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm rounded-1"
                  onClick={() => setShowOverdueModal(false)}
                >
                  Đóng thông báo
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm rounded-1 px-3"
                  onClick={() => {
                    setShowOverdueModal(false);
                    handleTabChange('tuition');
                  }}
                >
                  Đi tới mục Học phí →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="row g-4">
        <div className="col-12 col-md-3 col-xl-2">
          <StudentSidebar
            activeTab={activeTab}
            setActiveTab={handleTabChange}
            activeClass={currentClass}
            activeClasses={activeClasses}
            onSelectClass={setSelectedClassId}
            overdueBadgeCount={overdueBadgeCount}
          />
        </div>

        <div className="col-12 col-md-9 col-xl-10">
          {renderActiveView()}
        </div>
      </div>
    </div>
  );
};

export default StudentDashboard;
