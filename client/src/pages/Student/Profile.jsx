import DashboardLayout from '../../assets/components/DashboardLayout';
import UserProfileView from '../../assets/components/UserProfileView';
import '../styles/StudentDashboard.css';

export default function Profile() {
  return (
    <DashboardLayout activePage="profile" hideRightSidebar>
      <UserProfileView role="student" />
    </DashboardLayout>
  );
}
