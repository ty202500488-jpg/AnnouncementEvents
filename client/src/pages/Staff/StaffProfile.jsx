import StaffDashboardLayout from '../../assets/components/StaffDashboardLayout';
import UserProfileView from '../../assets/components/UserProfileView';
import '../styles/StaffDashboard.css';

export default function StaffProfile() {
  return (
    <StaffDashboardLayout activePage="profile" hideRightSidebar>
      <UserProfileView role="staff" />
    </StaffDashboardLayout>
  );
}
