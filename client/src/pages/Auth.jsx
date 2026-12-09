import { Fragment, useState, useRef, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Calendar, Megaphone, Bell } from 'lucide-react';
import wmsuLogo from '../assets/images/wmsu-logo.png';
import campusPhoto from '../assets/images/wmsu-login-campus.jpg';
import LegalModal from '../assets/components/LegalModal';
import { getDashboardPathForRole } from '../utils/authRole';
import '../pages/styles/Auth.css';
import revealStyles from '../styles/DashboardReveal.module.css';

const CAMPUS_FLOATING_PILLS = [
  {
    id: 'pill-announcements',
    className: 'is-top-right',
    Icon: Megaphone,
    title: 'Campus Announcements',
    meta: 'Official WMSU notices'
  },
  {
    id: 'pill-events',
    className: 'is-mid-left',
    Icon: Calendar,
    title: 'Upcoming Events',
    meta: 'QR check-in ready'
  },
  {
    id: 'pill-alerts',
    className: 'is-mid-right',
    Icon: Bell,
    title: 'Instant Updates',
    meta: 'College & org feeds'
  }
];

const collegeDepartments = {
  'College of Law (LAW)': 1,
  'College of Agriculture (COA)': 2,
  'College of Liberal Arts (CLA)': 3,
  'College of Architecture (COARCH)': 4,
  'College of Nursing (CN)': 5,
  'College of Asian & Islamic Studies (CAIS)': 6,
  'College of Computing Studies (CCS)': 7,
  'College of Forestry & Environmental Studies (CFES)': 8,
  'College of Criminal Justice Education (CCJE)': 9,
  'College of Home Economics (CHE)': 10,
  'College of Engineering (COE)': 11,
  'College of Medicine (CM)': 12,
  'College of Public Administration & Development Studies (CPADS)': 13,
  'College of Sports Science & Physical Education (CSSPE)': 14,
  'College of Science & Mathematics (CSM)': 15,
  'College of Social Work & Community Development (CSWCD)': 16,
  'College of Teacher Education (CTE)': 17
};

const collegeCourses = {
  LAW: [{ id: 1, name: 'BS Laws' }],
  COA: [
    { id: 2, name: 'BS Agriculture' },
    { id: 3, name: 'BS Food Technology' },
    { id: 4, name: 'BS Agribusiness' },
    { id: 5, name: 'Bachelor of Agricultural Technology' }
  ],
  CLA: [
    { id: 6, name: 'BS Accountancy' },
    { id: 7, name: 'BA History' },
    { id: 8, name: 'BA English' },
    { id: 9, name: 'BA Political Science' },
    { id: 10, name: 'BA Mass Communication – Journalism' },
    { id: 11, name: 'BA Mass Communication – Broadcasting' },
    { id: 12, name: 'BS Economics' },
    { id: 13, name: 'BS Psychology' }
  ],
  COARCH: [{ id: 14, name: 'BS Architecture' }],
  CN: [{ id: 15, name: 'BS Nursing' }],
  CAIS: [{ id: 16, name: 'Asian and Islamic Studies' }],
  CCS: [
    { id: 17, name: 'BS Computer Science (BSCS)' },
    { id: 18, name: 'BS Information Technology (BSIT)' },
    { id: 19, name: 'ACT AD' },
    { id: 20, name: 'ACT NT' }
  ],
  CFES: [
    { id: 21, name: 'BS Forestry' },
    { id: 22, name: 'BS Agroforestry' },
    { id: 23, name: 'BS Environmental Science' }
  ],
  CCJE: [{ id: 24, name: 'Criminal Justice Education' }],
  CHE: [
    { id: 25, name: 'BS Home Economics' },
    { id: 26, name: 'BS Nutrition & Dietetics' },
    { id: 27, name: 'BS Hospitality Management' }
  ],
  COE: [
    { id: 28, name: 'Agricultural and Biosystems Engineering' },
    { id: 29, name: 'BS Civil Engineering' },
    { id: 30, name: 'BS Computer Engineering' },
    { id: 31, name: 'BS Electrical Engineering' },
    { id: 32, name: 'BS Electronics Engineering' },
    { id: 33, name: 'BS Environmental Engineering' },
    { id: 34, name: 'BS Geodetic Engineering' },
    { id: 35, name: 'BS Industrial Engineering' },
    { id: 36, name: 'BS Mechanical Engineering' },
    { id: 37, name: 'BS Sanitary Engineering' }
  ],
  CM: [{ id: 38, name: 'Doctor of Medicine' }],
  CPADS: [{ id: 39, name: 'BS Public Administration' }],
  CSSPE: [
    { id: 40, name: 'BS Physical Education' },
    { id: 41, name: 'BS Exercise & Sports Sciences' }
  ],
  CSM: [
    { id: 42, name: 'BS Biology' },
    { id: 43, name: 'BS Chemistry' },
    { id: 44, name: 'BS Mathematics' },
    { id: 45, name: 'BS Statistics' },
    { id: 46, name: 'BS Physics' }
  ],
  CSWCD: [
    { id: 47, name: 'BS Social Work' },
    { id: 48, name: 'BS Community Development' }
  ],
  CTE: [
    { id: 49, name: 'Bachelor of Culture and Arts Education' },
    { id: 50, name: 'Bachelor of Early Childhood Education' },
    { id: 51, name: 'Bachelor of Elementary Education' },
    { id: 52, name: 'Bachelor of Secondary Education – English' },
    { id: 53, name: 'Bachelor of Secondary Education – Filipino' },
    { id: 54, name: 'Bachelor of Secondary Education – Mathematics' },
    { id: 55, name: 'Bachelor of Secondary Education – Sciences' },
    { id: 56, name: 'Bachelor of Secondary Education – Social Studies' },
    { id: 57, name: 'Bachelor of Secondary Education – Values Education' },
    { id: 58, name: 'Bachelor of Special Needs Education' }
  ]
};

const INITIAL_REG_DATA = {
  studentId: '',
  firstName: '',
  middleInitial: '',
  lastName: '',
  departmentId: '',
  programId: '',
  yearLevel: '',
  corPhoto: '',
  studentIdPhoto: '',
  studentIdBackPhoto: '',
  email: '',
  password: '',
  confirmPassword: '',
  termsAccepted: false
};

export default function Auth() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => (searchParams.get('tab') === 'register' ? 'register' : 'login'));
  const [selectedCollege, setSelectedCollege] = useState('');
  const [availableCourses, setAvailableCourses] = useState([]);
  
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [showForgotConfirmPassword, setShowForgotConfirmPassword] = useState(false);
  const [legalModalDoc, setLegalModalDoc] = useState(null); // null | 'terms' | 'privacy'

  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    title: '',
    message: '',
    type: 'error',
    onConfirm: null
  });

  const [inlineNotice, setInlineNotice] = useState(null);

  const showAlert = (title, message, type = 'error', onConfirm = null) => {
    if (onConfirm) {
      setModalConfig({
        isOpen: true,
        title,
        message,
        type,
        onConfirm
      });
    } else {
      setInlineNotice({ title, message, type });
    }
  };

  const closeModal = () => {
    if (modalConfig.onConfirm) {
      modalConfig.onConfirm();
    }
    setModalConfig({ isOpen: false, title: '', message: '', type: 'error', onConfirm: null });
  };

  const [loginData, setLoginData] = useState({ email: '', password: '' });
  const [regData, setRegData] = useState(INITIAL_REG_DATA);

  const [regStep, setRegStep] = useState(1); // 1 | 2 | 3 | 4 | 'awaiting_confirmation'
  const [activeCameraTarget, setActiveCameraTarget] = useState(null); // null | 'cor' | 'id' | 'resubmit_cor' | 'resubmit_id'
  const [cameraFacingMode, setCameraFacingMode] = useState('environment');
  const [cameraLoading, setCameraLoading] = useState(false);
  const [submittingReg, setSubmittingReg] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(600);
  const otpInputRefs = useRef([]);
  const [loginPhase, setLoginPhase] = useState('idle'); // 'idle' | 'loading' | 'exiting'
  const revealTimersRef = useRef([]);

  useEffect(() => {
    return () => {
      revealTimersRef.current.forEach((id) => clearTimeout(id));
      revealTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (regStep !== 'awaiting_confirmation' || otpSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setOtpSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [regStep, otpSecondsLeft]);
  const [resubmitModal, setResubmitModal] = useState({
    isOpen: false,
    mode: 'correction', // 'correction' | 'new_school_year'
    activeSchoolYear: '',
    token: '',
    remarks: '',
    corPhoto: '',
    studentIdPhoto: '',
    studentIdBackPhoto: '',
    submitting: false
  });

  const [forgotModal, setForgotModal] = useState({
    isOpen: false,
    step: 'request', // 'request' | 'otp' | 'password'
    email: '',
    otp: '',
    newPassword: '',
    confirmPassword: '',
    submitting: false,
    error: '',
    success: ''
  });
  const forgotOtpInputRefs = useRef([]);

  const openForgotModal = (e) => {
    if (e) e.preventDefault();
    setInlineNotice(null);
    setForgotModal({
      isOpen: true,
      step: 'request',
      email: loginData.email || '',
      otp: '',
      newPassword: '',
      confirmPassword: '',
      submitting: false,
      error: '',
      success: ''
    });
    setActiveTab('forgot');
  };

  const closeForgotModal = () => {
    setForgotModal((prev) => ({ ...prev, isOpen: false, submitting: false, error: '', success: '' }));
    setActiveTab('login');
  };

  const handleForgotRequestSubmit = async (e) => {
    e.preventDefault();
    const email = forgotModal.email.trim().toLowerCase();
    if (!email) {
      setForgotModal((prev) => ({ ...prev, error: 'Please enter your WMSU email address.' }));
      return;
    }
    if (!/^[^\s@]+@wmsu\.edu\.ph$/.test(email)) {
      setForgotModal((prev) => ({
        ...prev,
        error: 'Please enter your official WMSU school email address (@wmsu.edu.ph).'
      }));
      return;
    }
    setForgotModal((prev) => ({ ...prev, submitting: true, error: '', success: '' }));
    try {
      const res = await fetch('/api/users/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setForgotModal((prev) => ({
          ...prev,
          submitting: false,
          step: 'otp',
          success: data.message || 'If an account exists, a 6-digit recovery OTP has been sent to your email.'
        }));
      } else {
        setForgotModal((prev) => ({
          ...prev,
          submitting: false,
          error: data.message || 'Could not process password reset request.'
        }));
      }
    } catch (_) {
      setForgotModal((prev) => ({
        ...prev,
        submitting: false,
        error: 'Network error while requesting password reset.'
      }));
    }
  };

  const handleForgotVerifyOtp = async () => {
    const cleanOtp = forgotModal.otp.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      setForgotModal((prev) => ({ ...prev, error: 'Please enter the 6-digit OTP code.' }));
      return;
    }
    setForgotModal((prev) => ({ ...prev, submitting: true, error: '', success: '' }));
    try {
      const res = await fetch('/api/users/verify-reset-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotModal.email.trim().toLowerCase(),
          otp: cleanOtp
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.valid) {
        setForgotModal((prev) => ({
          ...prev,
          submitting: false,
          step: 'password',
          error: '',
          success: ''
        }));
      } else {
        setForgotModal((prev) => ({
          ...prev,
          submitting: false,
          error: data.message || 'Invalid or expired password reset code.'
        }));
      }
    } catch (_) {
      setForgotModal((prev) => ({
        ...prev,
        submitting: false,
        error: 'Network error while verifying reset code.'
      }));
    }
  };

  const handleForgotResetSubmit = async (e) => {
    e.preventDefault();
    const cleanOtp = forgotModal.otp.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      setForgotModal((prev) => ({ ...prev, error: 'Please enter the 6-digit OTP code.' }));
      return;
    }
    if (forgotModal.newPassword.length < 8) {
      setForgotModal((prev) => ({ ...prev, error: 'New password must be at least 8 characters long.' }));
      return;
    }
    if (forgotModal.newPassword !== forgotModal.confirmPassword) {
      setForgotModal((prev) => ({ ...prev, error: 'New password and confirmation do not match.' }));
      return;
    }
    setForgotModal((prev) => ({ ...prev, submitting: true, error: '', success: '' }));
    try {
      const res = await fetch('/api/users/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotModal.email.trim().toLowerCase(),
          otp: cleanOtp,
          newPassword: forgotModal.newPassword,
          confirmPassword: forgotModal.confirmPassword
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        closeForgotModal();
        setLoginData((prev) => ({ ...prev, email: forgotModal.email.trim().toLowerCase(), password: '' }));
        showAlert('Password Reset Complete', data.message || 'Your password has been reset. You can now sign in.', 'success');
      } else {
        setForgotModal((prev) => ({
          ...prev,
          submitting: false,
          error: data.message || 'Failed to reset password.'
        }));
      }
    } catch (_) {
      setForgotModal((prev) => ({
        ...prev,
        submitting: false,
        error: 'Network error while resetting password.'
      }));
    }
  };

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setActiveCameraTarget(null);
    setCameraLoading(false);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (activeCameraTarget && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [activeCameraTarget]);

  const startCamera = async (target, preferredFacingMode = cameraFacingMode) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showAlert(
        'Camera Unavailable',
        'Your browser does not support live camera access. Please allow camera permissions or use a supported browser.',
        'error'
      );
      return;
    }

    stopCameraStream();
    setCameraLoading(true);
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: preferredFacingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        });
      } catch (_) {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      setActiveCameraTarget(target);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      console.error('Camera access error:', err);
      showAlert(
        'Camera Permission Needed',
        'Could not access your camera. Please grant camera permissions in your browser and ensure no other app is using it.',
        'error'
      );
    } finally {
      setCameraLoading(false);
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) {
      showAlert('Camera Not Ready', 'Please wait for the live camera preview to load before capturing.', 'warning');
      return;
    }

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    if (activeCameraTarget === 'cor') {
      setRegData((prev) => ({ ...prev, corPhoto: dataUrl }));
    } else if (activeCameraTarget === 'id') {
      setRegData((prev) => ({ ...prev, studentIdPhoto: dataUrl }));
    } else if (activeCameraTarget === 'id_back') {
      setRegData((prev) => ({ ...prev, studentIdBackPhoto: dataUrl }));
    } else if (activeCameraTarget === 'resubmit_cor') {
      setResubmitModal((prev) => ({ ...prev, corPhoto: dataUrl }));
    } else if (activeCameraTarget === 'resubmit_id') {
      setResubmitModal((prev) => ({ ...prev, studentIdPhoto: dataUrl }));
    } else if (activeCameraTarget === 'resubmit_id_back') {
      setResubmitModal((prev) => ({ ...prev, studentIdBackPhoto: dataUrl }));
    }
    stopCameraStream();
  };

  const flipCamera = () => {
    const nextMode = cameraFacingMode === 'environment' ? 'user' : 'environment';
    setCameraFacingMode(nextMode);
    if (activeCameraTarget) {
      startCamera(activeCameraTarget, nextMode);
    }
  };

  const handleTabSwitch = (tab) => {
    setInlineNotice(null);
    if (tab !== 'register') {
      stopCameraStream();
    }
    setActiveTab(tab);
  };

  const resetRegistrationFlow = useCallback(() => {
    stopCameraStream();
    setRegData(INITIAL_REG_DATA);
    setSelectedCollege('');
    setAvailableCourses([]);
    setRegStep(1);
  }, [stopCameraStream]);

  useEffect(() => {
    if (activeTab !== 'register' || regStep !== 'awaiting_confirmation') return;
    const email = regData.email.trim().toLowerCase();
    if (!email) return;

    const pollStatus = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const res = await fetch(`/api/users/verification-status?email=${encodeURIComponent(email)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (
          data.is_email_verified &&
          String(data.verification_status || '').toLowerCase() !== 'rejected'
        ) {
          setLoginData((prev) => ({ ...prev, email }));
          resetRegistrationFlow();
          setActiveTab('login');
          const needsAdminVerif =
            data.require_admin_verification !== false &&
            String(data.verification_status || '').toLowerCase() !== 'verified';
          showAlert(
            'Email Confirmed!',
            needsAdminVerif
              ? 'Your WMSU Gmail address has been verified! Your COR & Student ID are now awaiting Administrator approval before you can sign in.'
              : 'Your WMSU Gmail address has been verified. You can now sign in to your account.',
            needsAdminVerif ? 'warning' : 'success'
          );
        }
      } catch (_) {
        // Ignore transient polling errors
      }
    };

    const intervalId = setInterval(pollStatus, 10000);
    return () => clearInterval(intervalId);
  }, [activeTab, regStep, regData.email, resetRegistrationFlow]);

  const handleNextStep = async () => {
    if (regStep === 1) {
      const trimmedId = regData.studentId.trim();
      if (!trimmedId || !regData.firstName.trim() || !regData.lastName.trim()) {
        showAlert('Required Fields', 'Please enter your Student ID, First Name, and Last Name to continue.', 'warning');
        return;
      }
      try {
        const res = await fetch(`/api/users/check-availability?student_id=${encodeURIComponent(trimmedId)}`);
        if (res.status === 409) {
          const data = await res.json();
          showAlert('Student ID Already Registered', data.message || 'This Student ID is already registered to a verified account.', 'warning');
          return;
        }
      } catch (_) {
        // Proceed if pre-check is temporarily unreachable; registration endpoint validates authoritatively
      }
      setRegStep(2);
      return;
    }
    if (regStep === 2) {
      if (!regData.departmentId || !regData.programId || !regData.yearLevel) {
        showAlert('Academic Details Required', 'Please select your College Department, Program/Course, and Year Level.', 'warning');
        return;
      }
      setRegStep(3);
      return;
    }
    if (regStep === 3) {
      if (!regData.corPhoto || !regData.studentIdPhoto || !regData.studentIdBackPhoto) {
        showAlert(
          'Photos Required',
          'Please take live camera photos of your Certificate of Registration (COR) and both the front and back of your WMSU Student ID.',
          'warning'
        );
        return;
      }
      stopCameraStream();
      setRegStep(4);
    }
  };

  const handlePrevStep = () => {
    stopCameraStream();
    if (typeof regStep === 'number' && regStep > 1) {
      setRegStep(regStep - 1);
    }
  };

  const handleResendConfirmation = async () => {
    const email = regData.email.trim().toLowerCase();
    if (!email) return;
    setResendingEmail(true);
    try {
      const response = await fetch('/api/users/resend-confirmation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await response.json();
      if (response.ok) {
        if (data.alreadyVerified) {
          setLoginData((prev) => ({ ...prev, email }));
          resetRegistrationFlow();
          setActiveTab('login');
          showAlert('Already Confirmed', data.message, 'success');
        } else {
          setOtpCode('');
          setOtpSecondsLeft(600);
          showAlert('OTP Sent', data.message || 'A new 6-digit OTP code has been sent to your email.', 'success');
        }
      } else {
        showAlert('Resend Failed', data.message || 'Could not resend confirmation email.', 'error');
      }
    } catch (err) {
      console.error('Resend error:', err);
      showAlert('Network Error', 'Could not reach the server to resend the confirmation email.', 'error');
    } finally {
      setResendingEmail(false);
    }
  };

  const handleCollegeChange = (e) => {
    const collegeKey = e.target.value;
    setSelectedCollege(collegeKey);
    const deptId = collegeDepartments[collegeKey];
    
    const match = collegeKey.match(/\(([^)]+)\)/);
    const courseKey = match ? match[1] : '';

    setRegData({ ...regData, departmentId: deptId, programId: '' });
    setAvailableCourses(collegeCourses[courseKey] || []);
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (loginPhase !== 'idle') return;
    setInlineNotice(null);
    setLoginPhase('loading');
    const submitStart = performance.now();

    try {
      const response = await fetch('/api/users/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginData),
      });
      const data = await response.json();
      if (response.ok) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        
        const targetPath = getDashboardPathForRole(
          data.user?.role_name || data.user?.role,
          data.user?.role_id ?? data.user?.user_roles ?? 3
        );

        const prefersReducedMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        if (prefersReducedMotion) {
          navigate(targetPath, { state: { dashboardReveal: true } });
          return;
        }

        const remainingLoadingMs = Math.max(0, 300 - (performance.now() - submitStart));
        const loadingTimer = setTimeout(() => {
          setLoginPhase('exiting');
          const handoffTimer = setTimeout(() => {
            navigate(targetPath, { state: { dashboardReveal: true } });
          }, 280);
          revealTimersRef.current.push(handoffTimer);
        }, remainingLoadingMs);
        revealTimersRef.current.push(loadingTimer);
      } else if (response.status === 403 && data.requiresEmailConfirmation) {
        setLoginPhase('idle');
        const targetEmail = data.email || loginData.email.trim().toLowerCase();
        setRegData((prev) => ({ ...prev, email: targetEmail }));
        setActiveTab('register');
        setRegStep('awaiting_confirmation');
        showAlert(
          'Email Confirmation Required',
          data.message || 'Please confirm your email address via the link sent to your Gmail before signing in.',
          'warning'
        );
      } else if (response.status === 403 && data.requiresAdminVerification) {
        setLoginPhase('idle');
        if ((data.verificationState === 'correction' || data.verificationState === 'new_school_year') && data.resubmitToken) {
          stopCameraStream();
          const isNewSy = data.verificationState === 'new_school_year';
          setResubmitModal({
            isOpen: true,
            mode: isNewSy ? 'new_school_year' : 'correction',
            activeSchoolYear: data.active_school_year || '',
            token: data.resubmitToken,
            remarks: isNewSy
              ? (data.message || '')
              : (data.verification_remarks || 'Please capture clearer photos of your COR and Student ID.'),
            corPhoto: '',
            studentIdPhoto: '',
            studentIdBackPhoto: '',
            submitting: false
          });
        } else if (data.verificationState === 'rejected') {
          showAlert(
            'Verification Rejected',
            data.message || 'Your student verification was rejected by an Administrator.',
            'error'
          );
        } else {
          showAlert(
            'Pending Admin Verification',
            data.message || 'Your email is confirmed, and your COR & Student ID are currently awaiting Administrator verification before you can sign in.',
            'warning'
          );
        }
      } else {
        setLoginPhase('idle');
        showAlert('Authentication Failed', data.message || 'Incorrect email or password. Please try again.', 'error');
      }
    } catch (err) {
      setLoginPhase('idle');
      console.error('Backend connection error:', err);
      showAlert('Connection Error', 'Could not connect to the backend server. Please try again shortly.', 'error');
    }
  };

  const closeResubmitModal = () => {
    stopCameraStream();
    setResubmitModal({
      isOpen: false,
      mode: 'correction',
      activeSchoolYear: '',
      token: '',
      remarks: '',
      corPhoto: '',
      studentIdPhoto: '',
      studentIdBackPhoto: '',
      submitting: false
    });
  };

  const handleResubmitSubmit = async () => {
    if (!resubmitModal.corPhoto || !resubmitModal.studentIdPhoto || !resubmitModal.studentIdBackPhoto) {
      showAlert(
        'Photos Required',
        'Please capture live camera photos of your Certificate of Registration (COR) and both the front and back of your WMSU Student ID.',
        'warning'
      );
      return;
    }

    stopCameraStream();
    setResubmitModal((prev) => ({ ...prev, submitting: true }));
    try {
      const response = await fetch('/api/users/resubmit-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resubmitToken: resubmitModal.token,
          corPhoto: resubmitModal.corPhoto,
          studentIdPhoto: resubmitModal.studentIdPhoto,
          studentIdBackPhoto: resubmitModal.studentIdBackPhoto
        })
      });
      const data = await response.json();
      if (response.ok) {
        closeResubmitModal();
        showAlert(
          'Documents Re-submitted!',
          data.message || 'Updated COR and Student ID photos submitted for Administrator review.',
          'success'
        );
      } else {
        setResubmitModal((prev) => ({ ...prev, submitting: false }));
        showAlert('Resubmission Failed', data.message || 'Could not resubmit your verification documents.', 'error');
      }
    } catch (err) {
      console.error('Resubmit verification error:', err);
      setResubmitModal((prev) => ({ ...prev, submitting: false }));
      showAlert('Network Error', 'Could not reach the server to resubmit your documents.', 'error');
    }
  };

  const renderCameraViewfinder = () => {
    if (!activeCameraTarget) return null;
    const isCor = activeCameraTarget === 'cor' || activeCameraTarget === 'resubmit_cor';
    const isIdBack = activeCameraTarget === 'id_back' || activeCameraTarget === 'resubmit_id_back';
    const targetLabel = isCor
      ? 'Certificate of Registration (COR)'
      : isIdBack
        ? 'WMSU Student ID (Back)'
        : 'WMSU Student ID (Front)';
    return (
      <div className="camera-viewfinder">
        <div className="camera-viewfinder-header">
          <span>
            Live Camera — {targetLabel}
          </span>
        </div>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="camera-video-el"
        />
        <div className="camera-controls-bar">
          <button type="button" className="btn-auth-secondary btn-compact" onClick={flipCamera}>
            Flip Camera
          </button>
          <button type="button" className="btn-auth-submit btn-compact" onClick={capturePhoto}>
            Capture Photo
          </button>
          <button type="button" className="btn-auth-secondary btn-compact" onClick={stopCameraStream}>
            Cancel
          </button>
        </div>
      </div>
    );
  };

  const renderDocCaptureGrid = ({
    corPhoto,
    studentIdPhoto,
    studentIdBackPhoto,
    corTarget,
    idTarget,
    idBackTarget
  }) => (
    <div className="camera-capture-grid">
      <div className={`camera-doc-card ${corPhoto ? 'captured' : ''}`}>
        <div className="camera-doc-row">
          <div className="camera-doc-info">
            <svg className="camera-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
              <circle cx="12" cy="13" r="4"></circle>
            </svg>
            <div className="camera-doc-text">
              <div className="camera-doc-title">Certificate of Registration (COR)</div>
              <span className={`camera-empty-hint ${corPhoto ? 'is-captured' : ''}`}>
                {corPhoto ? 'Live photo captured' : 'Live photo required'}
              </span>
            </div>
          </div>
          <button
            type="button"
            className={corPhoto ? 'btn-auth-secondary btn-compact' : 'btn-auth-submit btn-compact'}
            onClick={() => startCamera(corTarget)}
            disabled={cameraLoading}
          >
            {cameraLoading ? 'Starting...' : corPhoto ? 'Retake' : 'Open Camera'}
          </button>
        </div>
        {corPhoto && (
          <div className="captured-preview-wrap">
            <img src={corPhoto} alt="Captured COR" className="captured-preview-img" />
          </div>
        )}
      </div>

      <div className={`camera-doc-card ${studentIdPhoto ? 'captured' : ''}`}>
        <div className="camera-doc-row">
          <div className="camera-doc-info">
            <svg className="camera-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="2"></rect>
              <circle cx="8" cy="12" r="2"></circle>
              <line x1="13" y1="10" x2="19" y2="10"></line>
              <line x1="13" y1="14" x2="17" y2="14"></line>
            </svg>
            <div className="camera-doc-text">
              <div className="camera-doc-title">WMSU Student ID (Front)</div>
              <span className={`camera-empty-hint ${studentIdPhoto ? 'is-captured' : ''}`}>
                {studentIdPhoto ? 'Live photo captured' : 'Front side photo required'}
              </span>
            </div>
          </div>
          <button
            type="button"
            className={studentIdPhoto ? 'btn-auth-secondary btn-compact' : 'btn-auth-submit btn-compact'}
            onClick={() => startCamera(idTarget)}
            disabled={cameraLoading}
          >
            {cameraLoading ? 'Starting...' : studentIdPhoto ? 'Retake' : 'Open Camera'}
          </button>
        </div>
        {studentIdPhoto && (
          <div className="captured-preview-wrap">
            <img src={studentIdPhoto} alt="Captured Student ID Front" className="captured-preview-img" />
          </div>
        )}
      </div>

      <div className={`camera-doc-card ${studentIdBackPhoto ? 'captured' : ''}`}>
        <div className="camera-doc-row">
          <div className="camera-doc-info">
            <svg className="camera-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="2"></rect>
              <line x1="2" y1="10" x2="22" y2="10"></line>
              <line x1="6" y1="14" x2="14" y2="14"></line>
            </svg>
            <div className="camera-doc-text">
              <div className="camera-doc-title">WMSU Student ID (Back)</div>
              <span className={`camera-empty-hint ${studentIdBackPhoto ? 'is-captured' : ''}`}>
                {studentIdBackPhoto ? 'Live photo captured' : 'Back side photo required'}
              </span>
            </div>
          </div>
          <button
            type="button"
            className={studentIdBackPhoto ? 'btn-auth-secondary btn-compact' : 'btn-auth-submit btn-compact'}
            onClick={() => startCamera(idBackTarget)}
            disabled={cameraLoading}
          >
            {cameraLoading ? 'Starting...' : studentIdBackPhoto ? 'Retake' : 'Open Camera'}
          </button>
        </div>
        {studentIdBackPhoto && (
          <div className="captured-preview-wrap">
            <img src={studentIdBackPhoto} alt="Captured Student ID Back" className="captured-preview-img" />
          </div>
        )}
      </div>
    </div>
  );

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();

    if (regStep !== 4) return;

    const normalizedEmail = regData.email.trim().toLowerCase();
    if (!/^[^\s@]+@wmsu\.edu\.ph$/.test(normalizedEmail)) {
      showAlert('Invalid Email', 'Please use a valid @wmsu.edu.ph email address.', 'warning');
      return;
    }
    if (regData.password !== regData.confirmPassword) {
      showAlert('Password Mismatch', 'Passwords do not match. Please verify both fields.', 'warning');
      return;
    }
    if (regData.password.length < 8) {
      showAlert('Weak Password', 'Password must be at least 8 characters long.', 'warning');
      return;
    }
    if (!regData.termsAccepted) {
      showAlert('Terms Required', 'You must agree to the Terms & Conditions before registering.', 'warning');
      return;
    }
    if (!regData.corPhoto || !regData.studentIdPhoto || !regData.studentIdBackPhoto) {
      showAlert('Photos Required', 'Please capture live photos of your COR and both the front and back of your Student ID.', 'warning');
      setRegStep(3);
      return;
    }

    const payload = {
      student_id: regData.studentId.trim(),
      first_name: regData.firstName.trim(),
      middle_initial: regData.middleInitial ? regData.middleInitial.trim() : null,
      last_name: regData.lastName.trim(),
      department_id: Number(regData.departmentId),
      program_id: regData.programId ? Number(regData.programId) : null,
      year_level: regData.yearLevel,
      cor_photo: regData.corPhoto,
      student_id_photo: regData.studentIdPhoto,
      student_id_back_photo: regData.studentIdBackPhoto,
      email: normalizedEmail,
      password: regData.password,
      confirm_password: regData.confirmPassword,
      terms_accepted: regData.termsAccepted
    };

    setSubmittingReg(true);
    let response;
    try {
      response = await fetch('/api/users/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.error('Backend connection error:', err);
      setSubmittingReg(false);
      showAlert('Network Error', 'Could not reach the backend server. Please check your connection and try again.', 'error');
      return;
    }

    let data;
    try {
      data = await response.json();
    } catch (err) {
      console.error('Invalid registration API response:', err);
      setSubmittingReg(false);
      showAlert('Server Error', 'The server returned an invalid response structure.', 'error');
      return;
    }

    setSubmittingReg(false);
    if (response.ok) {
      stopCameraStream();
      setOtpCode('');
      setOtpSecondsLeft(600);
      setRegStep('awaiting_confirmation');
    } else {
      showAlert('Registration Failed', data.message || 'Registration could not be completed.', 'error');
    }
  };

  const handleVerifyOtp = async () => {
    const cleanOtp = otpCode.replace(/\D/g, '').trim();
    if (cleanOtp.length !== 6) {
      showAlert('Invalid Code', 'Please enter the 6-digit OTP code sent to your email.', 'warning');
      return;
    }

    setInlineNotice(null);
    setVerifyingOtp(true);
    try {
      const targetEmail = regData.email.trim().toLowerCase();
      const response = await fetch('/api/users/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, otp: cleanOtp })
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setOtpCode('');
        setLoginData((prev) => ({ ...prev, email: targetEmail }));
        resetRegistrationFlow();
        setActiveTab('login');
        showAlert('Email Verified', data.message || 'Your email has been verified. You can now sign in.', 'success');
      } else {
        showAlert('Verification Failed', data.message || 'Invalid or expired OTP code.', 'error');
      }
    } catch {
      showAlert('Network Error', 'Could not reach the server to verify your OTP code.', 'error');
    } finally {
      setVerifyingOtp(false);
    }
  };

  return (
    <div className="auth-page-root">
      <div className="auth-split-shell">
        {/* Left Visual Panel: Muted WMSU Campus Photo Fade + Minimal Floating Pills */}
        <aside className="auth-visual-panel" aria-label="WMSU Crimson Campus Portal">
          <div className="auth-campus-backdrop" aria-hidden="true">
            <img src={campusPhoto} alt="" className="auth-campus-photo" />
            <div className="auth-campus-tint" />
            <div className="auth-campus-fade" />

            {CAMPUS_FLOATING_PILLS.map(({ id, className, Icon, title, meta }, idx) => (
              <div
                key={id}
                className={`auth-floating-pill ${className}`}
                style={{ '--pill-delay': `${idx * 0.45}s` }}
              >
                <span className="auth-floating-pill-icon">
                  <Icon size={15} strokeWidth={2.2} />
                </span>
                <span className="auth-floating-pill-text">
                  <strong>{title}</strong>
                  <span>{meta}</span>
                </span>
              </div>
            ))}
          </div>

          {/* Top-Left Brand Lockup */}
          <Link to="/" className="auth-brand-lockup" aria-label="Back to CRIMSON Home">
            <img src={wmsuLogo} alt="CRIMSON Logo" className="auth-brand-logo-img" />
            <span className="auth-brand-name">
              CRIM<span className="auth-brand-accent">SON</span>
            </span>
          </Link>

          {/* Bottom-Left Editorial Hero Copy */}
          <div className="auth-hero-copy">
            <h1 className="auth-hero-title">
              <span className="auth-hero-line">Every campus update</span>
              <span className="auth-hero-line">
                every event <em>ready</em>
              </span>
            </h1>
            <p className="auth-hero-subtitle">
              Sign in to manage campus announcements, event registrations, and student updates — built for WMSU.
            </p>
          </div>
        </aside>

        {/* Right Form Panel */}
        <main className="login-wrapper">
          {loginPhase !== 'idle' && (
            <div className="auth-loading-bar" aria-hidden="true">
              <div className="auth-loading-bar-fill" />
            </div>
          )}
          <div className="auth-form-stage">
            <div className={`login-card-wrapper ${activeTab === 'register' ? 'wide-mode' : ''}`}>
              <div className={`login-card ${loginPhase === 'exiting' ? revealStyles.loginCardExit : ''}`}>
                <div className={`login-header ${activeTab === 'register' && regStep === 'awaiting_confirmation' ? 'is-otp-step' : ''}`}>
                  <h2 className="shimmer-glow-text">
                    {activeTab === 'login'
                      ? 'Welcome Back'
                      : activeTab === 'forgot'
                        ? 'Account Recovery'
                        : 'Create Account'}
                  </h2>
                  {activeTab === 'login' && (
                    <p><span>Sign in to continue</span></p>
                  )}

                  {activeTab === 'forgot' && (() => {
                    const recoverySteps = [
                      { step: 1, key: 'request', label: 'Verify Email' },
                      { step: 2, key: 'otp', label: 'Enter OTP Code' },
                      { step: 3, key: 'password', label: 'New Password' }
                    ];
                    const currentRecoveryNum =
                      forgotModal.step === 'password' ? 3 : forgotModal.step === 'otp' ? 2 : 1;
                    const currentRecoveryLabel =
                      recoverySteps.find((s) => s.step === currentRecoveryNum)?.label || 'Verify Email';

                    return (
                      <div className="reg-stepper-wrap" aria-label="Account Recovery Progress">
                        <div className="reg-stepper-track">
                          {recoverySteps.map((s, idx) => {
                            const isDone = s.step < currentRecoveryNum;
                            const isActive = s.step === currentRecoveryNum;
                            const connectorDone = s.step < currentRecoveryNum;
                            const connectorPartial = s.step === currentRecoveryNum;

                            return (
                              <Fragment key={s.step}>
                                <div
                                  className={`reg-step-circle ${isDone ? 'is-done' : ''} ${isActive ? 'is-active' : ''}`}
                                  aria-current={isActive ? 'step' : undefined}
                                  title={s.label}
                                >
                                  {s.step === 3 ? (
                                    <i className="fa-solid fa-check" aria-hidden="true"></i>
                                  ) : (
                                    s.step
                                  )}
                                </div>
                                {idx < recoverySteps.length - 1 && (
                                  <div className="reg-step-connector" aria-hidden="true">
                                    <div
                                      className={`reg-step-connector-fill ${connectorDone ? 'is-full' : connectorPartial ? 'is-half' : ''}`}
                                    />
                                  </div>
                                )}
                              </Fragment>
                            );
                          })}
                        </div>
                        <div className="reg-stepper-caption">
                          <span>Step {currentRecoveryNum} of {recoverySteps.length} &middot; <strong>{currentRecoveryLabel}</strong></span>
                        </div>
                      </div>
                    );
                  })()}

              {activeTab === 'register' && regStep !== 'awaiting_confirmation' && (() => {
                const steps = [
                  { step: 1, label: 'Personal Information' },
                  { step: 2, label: 'Academic Details' },
                  { step: 3, label: 'COR & Student ID' },
                  { step: 4, label: 'Account Credentials' }
                ];
                const currentStepNum = typeof regStep === 'number' ? regStep : 1;
                const currentLabel = steps.find((s) => s.step === currentStepNum)?.label || 'Personal Information';

                return (
                  <div className="reg-stepper-wrap" aria-label="Registration Progress">
                    <div className="reg-stepper-track">
                      {steps.map((s, idx) => {
                        const isDone = s.step < currentStepNum;
                        const isActive = s.step === currentStepNum;
                        const connectorDone = s.step < currentStepNum;
                        const connectorPartial = s.step === currentStepNum;

                        return (
                          <Fragment key={s.step}>
                            <div
                              className={`reg-step-circle ${isDone ? 'is-done' : ''} ${isActive ? 'is-active' : ''}`}
                              aria-current={isActive ? 'step' : undefined}
                              title={s.label}
                            >
                              {s.step === 4 ? (
                                <i className="fa-solid fa-check" aria-hidden="true"></i>
                              ) : (
                                s.step
                              )}
                            </div>
                            {idx < steps.length - 1 && (
                              <div className="reg-step-connector" aria-hidden="true">
                                <div
                                  className={`reg-step-connector-fill ${connectorDone ? 'is-full' : connectorPartial ? 'is-half' : ''}`}
                                />
                              </div>
                            )}
                          </Fragment>
                        );
                      })}
                    </div>
                    <div className="reg-stepper-caption">
                      <span>Step {currentStepNum} of {steps.length} &middot; <strong>{currentLabel}</strong></span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {inlineNotice && (
              <div className={`auth-inline-notice is-${inlineNotice.type || 'error'}`} role="alert">
                <i
                  className={`fa-solid ${
                    inlineNotice.type === 'success'
                      ? 'fa-circle-check'
                      : inlineNotice.type === 'warning'
                        ? 'fa-triangle-exclamation'
                        : 'fa-circle-exclamation'
                  }`}
                  aria-hidden="true"
                ></i>
                <div className="auth-inline-notice-copy">
                  {inlineNotice.title && <strong>{inlineNotice.title}</strong>}
                  <span>{inlineNotice.message}</span>
                </div>
                <button
                  type="button"
                  className="auth-inline-notice-close"
                  onClick={() => setInlineNotice(null)}
                  aria-label="Dismiss message"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleLoginSubmit} className={`auth-form ${activeTab === 'login' ? 'active' : ''}`}>
              <div className="form-group">
                <label className="form-label">Email</label>
                <div className="input-container">
                  <input 
                    type="text" 
                    placeholder="Enter your WMSU email" 
                    value={loginData.email}
                    onChange={(e) => setLoginData({ ...loginData, email: e.target.value })}
                    required 
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Password</label>
                <div className="input-container password-container">
                  <input 
                    type={showLoginPassword ? 'text' : 'password'} 
                    placeholder="Enter your password" 
                    value={loginData.password}
                    onChange={(e) => setLoginData({ ...loginData, password: e.target.value })}
                    required 
                  />
                  <button 
                    type="button" 
                    className={`toggle-password-btn ${showLoginPassword ? 'visible' : ''}`} 
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                  >
                    <svg className="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                    <svg className="eye-off-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className={`btn-auth-submit btn-block ${loginPhase !== 'idle' ? revealStyles.submitBtnLoading : ''}`}
                disabled={loginPhase !== 'idle'}
                aria-busy={loginPhase !== 'idle'}
              >
                {loginPhase !== 'idle' ? (
                  <span className={revealStyles.submitBtnContent}>
                    <span className={revealStyles.submitSpinner} aria-hidden="true" />
                    <span>Signing in...</span>
                  </span>
                ) : (
                  'Sign In'
                )}
              </button>
            </form>

            {/* Register Form */}
            <form onSubmit={handleRegisterSubmit} className={`auth-form ${activeTab === 'register' ? 'active' : ''}`}>
              <canvas ref={canvasRef} style={{ display: 'none' }} />

              {/* STEP 1: PERSONAL INFORMATION */}
              {regStep === 1 && (
                <div className="reg-step-panel">
                  <div className="form-group">
                    <label className="form-label">Student ID <span className="required-star">*</span></label>
                    <div className="input-container">
                      <input
                        type="text"
                        placeholder="e.g., 2024-01234"
                        value={regData.studentId}
                        onChange={(e) => setRegData({ ...regData, studentId: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-row three-cols-name">
                    <div className="form-group">
                      <label className="form-label">First Name <span className="required-star">*</span></label>
                      <div className="input-container">
                        <input
                          type="text"
                          placeholder="First Name"
                          value={regData.firstName}
                          onChange={(e) => setRegData({ ...regData, firstName: e.target.value })}
                          required
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label className="form-label">
                        Middle Initial <span className="optional-tag">(Optional)</span>
                      </label>
                      <div className="input-container">
                        <input
                          type="text"
                          placeholder="M."
                          maxLength="5"
                          value={regData.middleInitial}
                          onChange={(e) => setRegData({ ...regData, middleInitial: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label className="form-label">Last Name <span className="required-star">*</span></label>
                      <div className="input-container">
                        <input
                          type="text"
                          placeholder="Last Name"
                          value={regData.lastName}
                          onChange={(e) => setRegData({ ...regData, lastName: e.target.value })}
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <button type="button" className="btn-auth-submit btn-block" onClick={handleNextStep}>
                    Next
                  </button>
                </div>
              )}

              {/* STEP 2: ACADEMIC DETAILS */}
              {regStep === 2 && (
                <div className="reg-step-panel">
                  <div className="form-group">
                    <label className="form-label">College / Department <span className="required-star">*</span></label>
                    <div className="input-container select-container">
                      <select value={selectedCollege} onChange={handleCollegeChange} required>
                        <option value="" disabled>Select Department</option>
                        {Object.keys(collegeDepartments).map((col) => (
                          <option key={col} value={col}>{col}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-row two-cols">
                    <div className="form-group">
                      <label className="form-label">Program / Course <span className="required-star">*</span></label>
                      <div className="input-container select-container">
                        <select
                          value={regData.programId}
                          onChange={(e) => setRegData({ ...regData, programId: e.target.value })}
                          disabled={!selectedCollege}
                          required
                        >
                          <option value="" disabled>{selectedCollege ? 'Select Course' : 'Select Dept First'}</option>
                          {availableCourses.map((course) => (
                            <option key={course.id} value={course.id}>{course.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="form-group">
                      <label className="form-label">Year Level <span className="required-star">*</span></label>
                      <div className="input-container select-container">
                        <select
                          value={regData.yearLevel}
                          onChange={(e) => setRegData({ ...regData, yearLevel: e.target.value })}
                          required
                        >
                          <option value="" disabled>Select Year</option>
                          <option value="1st Year">1st Year</option>
                          <option value="2nd Year">2nd Year</option>
                          <option value="3rd Year">3rd Year</option>
                          <option value="4th Year">4th Year</option>
                          <option value="5th Year">5th Year</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="step-actions-row">
                    <button type="button" className="btn-auth-secondary" onClick={handlePrevStep}>
                      Back
                    </button>
                    <button type="button" className="btn-auth-submit" onClick={handleNextStep}>
                      Next
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: COR & STUDENT ID LIVE CAMERA CAPTURE */}
              {regStep === 3 && (
                <div className="reg-step-panel">
                  {!resubmitModal.isOpen && renderCameraViewfinder()}
                  {renderDocCaptureGrid({
                    corPhoto: regData.corPhoto,
                    studentIdPhoto: regData.studentIdPhoto,
                    studentIdBackPhoto: regData.studentIdBackPhoto,
                    corTarget: 'cor',
                    idTarget: 'id',
                    idBackTarget: 'id_back'
                  })}

                  <div className="step-actions-row">
                    <button type="button" className="btn-auth-secondary" onClick={handlePrevStep}>
                      Back
                    </button>
                    <button type="button" className="btn-auth-submit" onClick={handleNextStep}>
                      Next
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: ACCOUNT CREDENTIALS */}
              {regStep === 4 && (
                <div className="reg-step-panel">
                  <div className="form-group">
                    <label className="form-label">WMSU Email <span className="required-star">*</span></label>
                    <div className="input-container">
                      <input
                        type="email"
                        placeholder="username@wmsu.edu.ph"
                        value={regData.email}
                        onChange={(e) => setRegData({ ...regData, email: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-row two-cols">
                    <div className="form-group">
                      <label className="form-label">Password <span className="required-star">*</span></label>
                      <div className="input-container password-container">
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          placeholder="••••••••"
                          value={regData.password}
                          onChange={(e) => setRegData({ ...regData, password: e.target.value })}
                          required
                        />
                        <button
                          type="button"
                          className={`toggle-password-btn ${showRegPassword ? 'visible' : ''}`}
                          onClick={() => setShowRegPassword(!showRegPassword)}
                        >
                          <svg className="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                          <svg className="eye-off-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                        </button>
                      </div>
                    </div>

                    <div className="form-group">
                      <label className="form-label">Confirm Password <span className="required-star">*</span></label>
                      <div className="input-container password-container">
                        <input
                          type={showRegConfirmPassword ? 'text' : 'password'}
                          placeholder="••••••••"
                          value={regData.confirmPassword}
                          onChange={(e) => setRegData({ ...regData, confirmPassword: e.target.value })}
                          required
                        />
                        <button
                          type="button"
                          className={`toggle-password-btn ${showRegConfirmPassword ? 'visible' : ''}`}
                          onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                        >
                          <svg className="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                          <svg className="eye-off-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="form-options">
                    <label className="remember-me">
                      <input
                        type="checkbox"
                        checked={regData.termsAccepted}
                        onChange={(e) => setRegData({ ...regData, termsAccepted: e.target.checked })}
                        required
                      />
                      <span>
                        I agree to the{' '}
                        <a
                          href="#terms"
                          className="inline-link"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setLegalModalDoc('terms');
                          }}
                        >
                          Terms &amp; Conditions
                        </a>
                      </span>
                    </label>
                  </div>

                  <div className="step-actions-row">
                    <button type="button" className="btn-auth-secondary" onClick={handlePrevStep} disabled={submittingReg}>
                      Back
                    </button>
                    <button type="submit" className="btn-auth-submit" disabled={submittingReg}>
                      {submittingReg ? 'Creating Account...' : 'Create Account'}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 5: EMAIL OTP VERIFICATION */}
              {regStep === 'awaiting_confirmation' && (
                <div className="otp-verify-panel">
                  <div className="otp-divider-line" aria-hidden="true" />
                  <p className="otp-subtitle">
                    Enter the 6-digit verification code sent to{' '}
                    <strong>{regData.email.trim().toLowerCase()}</strong>
                  </p>

                  <div
                    className="otp-boxes-row"
                    role="group"
                    aria-label="6-digit OTP verification code"
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                      if (pasted) {
                        e.preventDefault();
                        setOtpCode(pasted);
                        const focusIdx = Math.min(pasted.length, 5);
                        otpInputRefs.current[focusIdx]?.focus();
                      }
                    }}
                  >
                    {Array.from({ length: 6 }).map((_, idx) => {
                      const digit = otpCode[idx] || '';
                      return (
                        <input
                          key={idx}
                          ref={(el) => { otpInputRefs.current[idx] = el; }}
                          type="text"
                          inputMode="numeric"
                          maxLength={1}
                          aria-label={`OTP digit ${idx + 1}`}
                          className={`otp-digit-box ${digit ? 'is-filled' : ''}`}
                          value={digit}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '').slice(-1);
                            const chars = otpCode.padEnd(6, ' ').split('');
                            chars[idx] = val || ' ';
                            const nextOtp = chars.join('').replace(/\s+/g, '');
                            setOtpCode(nextOtp);
                            if (val && idx < 5) {
                              otpInputRefs.current[idx + 1]?.focus();
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Backspace' && !digit && idx > 0) {
                              e.preventDefault();
                              const chars = otpCode.padEnd(6, ' ').split('');
                              chars[idx - 1] = ' ';
                              setOtpCode(chars.join('').replace(/\s+/g, ''));
                              otpInputRefs.current[idx - 1]?.focus();
                            } else if (e.key === 'ArrowLeft' && idx > 0) {
                              otpInputRefs.current[idx - 1]?.focus();
                            } else if (e.key === 'ArrowRight' && idx < 5) {
                              otpInputRefs.current[idx + 1]?.focus();
                            }
                          }}
                        />
                      );
                    })}
                  </div>

                  <div className="otp-divider-line otp-divider-line-sm" aria-hidden="true" />
                  <p className="otp-expiry-note">
                    {otpSecondsLeft > 0
                      ? `Code Expires: ${Math.floor(otpSecondsLeft / 60)}m ${String(otpSecondsLeft % 60).padStart(2, '0')}s`
                      : 'Code Expired — Click Resend Code'}
                  </p>
                  <div className="otp-divider-line" aria-hidden="true" />

                  <div className="step-actions-row">
                    <button
                      type="button"
                      className="btn-auth-secondary"
                      onClick={handleResendConfirmation}
                      disabled={resendingEmail || verifyingOtp}
                    >
                      {resendingEmail ? 'Sending...' : 'Resend Code'}
                    </button>
                    <button
                      type="button"
                      className="btn-auth-submit"
                      onClick={handleVerifyOtp}
                      disabled={verifyingOtp || otpCode.length !== 6}
                    >
                      {verifyingOtp ? 'Verifying...' : 'Verify OTP'}
                    </button>
                  </div>
                </div>
              )}
            </form>

            {/* Forgot Password Inline Flow (replaces modal) */}
            {activeTab === 'forgot' && (
              <div className="auth-form active">
                {forgotModal.error && (
                  <div className="auth-inline-notice is-error" role="alert">
                    <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                    <div className="auth-inline-notice-copy">
                      <span>{forgotModal.error}</span>
                    </div>
                  </div>
                )}
                {forgotModal.success && (
                  <div className="auth-inline-notice is-success" role="status">
                    <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
                    <div className="auth-inline-notice-copy">
                      <span>{forgotModal.success}</span>
                    </div>
                  </div>
                )}

                {forgotModal.step === 'request' && (
                  <form onSubmit={handleForgotRequestSubmit} className="auth-form active">
                    <div className="form-group">
                      <label className="form-label">WMSU Email <span className="required-star">*</span></label>
                      <div className="input-container">
                        <input
                          type="email"
                          placeholder="Enter your WMSU email"
                          value={forgotModal.email}
                          onChange={(e) => setForgotModal((prev) => ({ ...prev, email: e.target.value, error: '' }))}
                          required
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="btn-auth-submit btn-block"
                      disabled={forgotModal.submitting}
                    >
                      {forgotModal.submitting ? 'Sending Recovery Code...' : 'Send Recovery OTP'}
                    </button>
                  </form>
                )}

                {forgotModal.step === 'otp' && (
                  <div className="reg-step-panel">
                    <p className="otp-subtitle" style={{ margin: '0 auto', textAlign: 'center' }}>
                      Enter the 6-digit recovery code sent to{' '}
                      <strong>{forgotModal.email.trim().toLowerCase()}</strong>
                    </p>

                    <div
                      className="otp-boxes-row"
                      style={{ margin: '0.25rem auto' }}
                      role="group"
                      aria-label="6-digit recovery OTP code"
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                        if (pasted) {
                          e.preventDefault();
                          setForgotModal((prev) => ({ ...prev, otp: pasted, error: '' }));
                          const focusIdx = Math.min(pasted.length, 5);
                          forgotOtpInputRefs.current[focusIdx]?.focus();
                        }
                      }}
                    >
                      {Array.from({ length: 6 }).map((_, idx) => {
                        const digit = forgotModal.otp[idx] || '';
                        return (
                          <input
                            key={idx}
                            ref={(el) => { forgotOtpInputRefs.current[idx] = el; }}
                            type="text"
                            inputMode="numeric"
                            maxLength={1}
                            aria-label={`Recovery OTP digit ${idx + 1}`}
                            className={`otp-digit-box ${digit ? 'is-filled' : ''}`}
                            value={digit}
                            onChange={(e) => {
                              const val = e.target.value.replace(/\D/g, '').slice(-1);
                              const chars = forgotModal.otp.padEnd(6, ' ').split('');
                              chars[idx] = val || ' ';
                              const nextOtp = chars.join('').replace(/\s+/g, '');
                              setForgotModal((prev) => ({ ...prev, otp: nextOtp, error: '' }));
                              if (val && idx < 5) {
                                forgotOtpInputRefs.current[idx + 1]?.focus();
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Backspace' && !digit && idx > 0) {
                                e.preventDefault();
                                const chars = forgotModal.otp.padEnd(6, ' ').split('');
                                chars[idx - 1] = ' ';
                                setForgotModal((prev) => ({ ...prev, otp: chars.join('').replace(/\s+/g, ''), error: '' }));
                                forgotOtpInputRefs.current[idx - 1]?.focus();
                              } else if (e.key === 'ArrowLeft' && idx > 0) {
                                forgotOtpInputRefs.current[idx - 1]?.focus();
                              } else if (e.key === 'ArrowRight' && idx < 5) {
                                forgotOtpInputRefs.current[idx + 1]?.focus();
                              }
                            }}
                          />
                        );
                      })}
                    </div>

                    <div className="step-actions-row">
                      <button
                        type="button"
                        className="btn-auth-secondary"
                        onClick={() => setForgotModal((prev) => ({ ...prev, step: 'request', error: '', success: '' }))}
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        className="btn-auth-submit"
                        disabled={forgotModal.submitting}
                        onClick={handleForgotVerifyOtp}
                      >
                        {forgotModal.submitting ? 'Verifying...' : 'Verify OTP'}
                      </button>
                    </div>
                  </div>
                )}

                {forgotModal.step === 'password' && (
                  <form onSubmit={handleForgotResetSubmit} className="auth-form active">
                    <div className="form-group">
                      <label className="form-label">New Password <span className="required-star">*</span></label>
                      <div className="input-container password-container">
                        <input
                          type={showForgotNewPassword ? 'text' : 'password'}
                          placeholder="Min. 8 characters"
                          value={forgotModal.newPassword}
                          onChange={(e) => setForgotModal((prev) => ({ ...prev, newPassword: e.target.value, error: '' }))}
                          required
                        />
                        <button
                          type="button"
                          className={`toggle-password-btn ${showForgotNewPassword ? 'visible' : ''}`}
                          onClick={() => setShowForgotNewPassword(!showForgotNewPassword)}
                          aria-label={showForgotNewPassword ? 'Hide password' : 'Show password'}
                        >
                          <svg className="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                          <svg className="eye-off-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                        </button>
                      </div>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Confirm New Password <span className="required-star">*</span></label>
                      <div className="input-container password-container">
                        <input
                          type={showForgotConfirmPassword ? 'text' : 'password'}
                          placeholder="Confirm new password"
                          value={forgotModal.confirmPassword}
                          onChange={(e) => setForgotModal((prev) => ({ ...prev, confirmPassword: e.target.value, error: '' }))}
                          required
                        />
                        <button
                          type="button"
                          className={`toggle-password-btn ${showForgotConfirmPassword ? 'visible' : ''}`}
                          onClick={() => setShowForgotConfirmPassword(!showForgotConfirmPassword)}
                          aria-label={showForgotConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        >
                          <svg className="eye-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                          <svg className="eye-off-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                        </button>
                      </div>
                    </div>
                    <div className="step-actions-row">
                      <button
                        type="button"
                        className="btn-auth-secondary"
                        onClick={() => setForgotModal((prev) => ({ ...prev, step: 'otp', error: '', success: '' }))}
                        disabled={forgotModal.submitting}
                      >
                        Back
                      </button>
                      <button type="submit" className="btn-auth-submit" disabled={forgotModal.submitting}>
                        {forgotModal.submitting ? 'Resetting...' : 'Reset Password'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            <div className="login-footer">
              {activeTab === 'login' ? (
                <>
                  <div className="auth-switch-divider">
                    <button
                      type="button"
                      className="auth-switch-inline-btn"
                      onClick={() => handleTabSwitch('register')}
                    >
                      <span>DON&apos;T HAVE AN ACCOUNT?</span>
                      <strong>REGISTER</strong>
                    </button>
                  </div>
                  <div className="auth-footer-links">
                    <a href="#forgot" className="auth-footer-link" onClick={openForgotModal}>Forgot Password?</a>
                  </div>
                </>
              ) : activeTab === 'forgot' ? (
                <div className="auth-switch-divider">
                  <button
                    type="button"
                    className="auth-switch-inline-btn"
                    onClick={closeForgotModal}
                  >
                    <span>REMEMBERED YOUR PASSWORD?</span>
                    <strong>SIGN IN</strong>
                  </button>
                </div>
              ) : regStep !== 'awaiting_confirmation' ? (
                <div className="auth-switch-divider">
                  <button
                    type="button"
                    className="auth-switch-inline-btn"
                    onClick={() => handleTabSwitch('login')}
                  >
                    <span>ALREADY HAVE AN ACCOUNT?</span>
                    <strong>SIGN IN</strong>
                  </button>
                </div>
              ) : null}
                </div>
              </div>
            </div>

            <footer className="auth-legal-footer">
              By continuing, you agree to our{' '}
              <a
                href="#terms"
                onClick={(e) => {
                  e.preventDefault();
                  setLegalModalDoc('terms');
                }}
              >
                Terms
              </a>{' '}
              and{' '}
              <a
                href="#privacy"
                onClick={(e) => {
                  e.preventDefault();
                  setLegalModalDoc('privacy');
                }}
              >
                Privacy Policy
              </a>
            </footer>
          </div>
        </main>
      </div>

      {/* Pre-Login Resubmit Modal (Admin Correction or New School Year Re-Verification) */}
      {resubmitModal.isOpen && (
        <div className="auth-modal-backdrop" onClick={closeResubmitModal}>
          <div className="auth-modal-card warning resubmit-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="auth-modal-title">
              {resubmitModal.mode === 'new_school_year'
                ? 'New School Year Verification Required'
                : 'Corrections Requested'}
            </h3>
            <p className="auth-modal-message">
              {resubmitModal.mode === 'new_school_year'
                ? `A new school year${resubmitModal.activeSchoolYear ? ` (${resubmitModal.activeSchoolYear})` : ''} is now active. Your existing account is intact—please submit a newly validated COR and the front and back of your WMSU ID to continue.`
                : 'Please capture updated photos of your COR and WMSU Student ID before an Administrator can approve your account.'}
            </p>
            {resubmitModal.mode !== 'new_school_year' && resubmitModal.remarks && (
              <div className="remarks-callout">
                <strong>Admin Remarks:</strong> {resubmitModal.remarks}
              </div>
            )}

            {renderCameraViewfinder()}
            {renderDocCaptureGrid({
              corPhoto: resubmitModal.corPhoto,
              studentIdPhoto: resubmitModal.studentIdPhoto,
              studentIdBackPhoto: resubmitModal.studentIdBackPhoto,
              corTarget: 'resubmit_cor',
              idTarget: 'resubmit_id',
              idBackTarget: 'resubmit_id_back'
            })}

            <div className="step-actions-row" style={{ marginTop: '1rem' }}>
              <button
                type="button"
                className="btn-auth-secondary"
                onClick={closeResubmitModal}
                disabled={resubmitModal.submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-auth-submit"
                onClick={handleResubmitSubmit}
                disabled={resubmitModal.submitting}
              >
                {resubmitModal.submitting ? 'Submitting...' : 'Submit Updated Photos'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modern Notification Modal UI: Only displays on errors or validation warnings */}
      {modalConfig.isOpen && (
        <div className="auth-modal-backdrop" onClick={closeModal}>
          <div className={`auth-modal-card ${modalConfig.type}`} onClick={(e) => e.stopPropagation()}>
            <div className="auth-modal-icon-badge">
              {modalConfig.type === 'success' && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
              )}
              {modalConfig.type === 'error' && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>
              )}
              {modalConfig.type === 'warning' && (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
              )}
            </div>

            <h3 className="auth-modal-title">{modalConfig.title}</h3>
            <p className="auth-modal-message">{modalConfig.message}</p>

            <button type="button" className="btn-auth-submit modal-action-btn" onClick={closeModal}>
              Continue
            </button>
          </div>
        </div>
      )}

      <LegalModal
        activeDoc={legalModalDoc}
        onChangeDoc={setLegalModalDoc}
        onClose={() => setLegalModalDoc(null)}
        onAcceptTerms={activeTab === 'register' ? () => {
          setRegData((prev) => ({ ...prev, termsAccepted: true }));
          setLegalModalDoc(null);
        } : undefined}
      />
    </div>
  );
}