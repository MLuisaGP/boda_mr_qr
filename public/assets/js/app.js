/**
 * BODA MICHELLE & RENÉ — PWA App Móvil & Escritorio para Invitados
 * Portada con Slideshow Tenue + Pétalos, Navegación Hamburguesa con Cámara Destacada,
 * Cámara en Vivo Multi-Captura (Foto/Video/Galería, sin límite de recuerdos),
 * Gestión de Recuerdos, Galería Animada y Libro de Firmas tipo Libro.
 */

(function () {
  'use strict';

  const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB para foto optimizada
  const MAX_THUMB_SIZE = 1.5 * 1024 * 1024; // 1.5 MB para thumbnail/portada nítida
  const MAX_VIDEO_SIZE = 200 * 1024 * 1024; // 200 MB máximo por video (soporta 1080p 60fps y 4K 30fps)
  const MAX_VIDEO_SIZE_MB = Math.round(MAX_VIDEO_SIZE / (1024 * 1024));
  const MAX_VIDEO_DURATION = 60; // 60 segundos máximo por video
  const GALLERY_PAGE_SIZE = 24; // Recuerdos por página en /galeria
  const MY_UPLOADS_PAGE_SIZE = 48; // Recuerdos por página en Mis Recuerdos Publicados (/camara)
  const SIGNATURE_FONTS = ['ballet', 'lavishly_yours', 'tangerine', 'annie_use_your_telescope', 'indie_flower', 'oooh_baby', 'italianno'];
  const UPLOAD_DEADLINE_FALLBACK = '2026-12-21T23:59:59-06:00';
  const UPLOAD_CLOSED_MSG = 'El periodo para subir fotos y videos cerró el 21 de diciembre de 2026. ¡Gracias por compartir tus recuerdos!';
  const STANDBY_DB_NAME = 'boda_mr_standby_db';
  const STANDBY_DB_VERSION = 1;
  const STANDBY_COOKIE_NAME = 'mr_standby_sid';

  let serverUploadsClosed = Boolean(document.body && document.body.dataset.uploadsClosed === '1');
  let uploadDeadlineMs = Date.parse((document.body && document.body.dataset.uploadDeadline) || UPLOAD_DEADLINE_FALLBACK);

  let currentGuest = null;
  let currentFilter = 'all';
  let allMediaCache = [];
  let myMediaCache = [];
  let myUploadsPage = 1;
  let myUploadsHasMore = false;
  let myUploadsLoading = false;
  let standbyDb = null;
  let standbyItems = []; // [{ id, file, name, mimeType, type, size, duration, previewBlob, selected, createdAt, thumbUrl, fullUrl }]
  let isPublishingStandby = false;
  let pendingPublishStandby = false;
  let galleryCurrentPage = 0;
  let galleryTotal = 0;
  let galleryHasMore = false;
  let galleryIsLoading = false;
  let galleryRequestVersion = 0;
  let galleryLoadedItemIds = new Set();
  let galleryObserver = null;
  let galleryLastGuestToken = null;
  let galleryActiveLoadPromise = null;
  let guestbookEntries = [];
  let celebratingSignatureId = null;
  let signatureCelebrationTimer = null;
  let currentBookPage = 1;
  let currentBookPageSize = 5;
  let bookPageFlipInstance = null;
  let bookIsFlipping = false;
  let lastMountedBookKey = '';
  let lastFlipCommitTs = 0;
  let lastFlipEndTs = 0;
  let bookLastDragDx = 0;
  const BOOK_FLIP_SETTLE_MS = 120;

  // Estado de Cámara en Vivo Multi-Captura (Foto/Video sin Retake)
  let cameraStream = null;
  let cameraRequestId = 0;
  let currentFacingMode = 'environment';
  let currentCameraMode = 'photo'; // 'photo' | 'video'
  let cameraTorchEnabled = false;
  let cameraZoomCapabilities = null;
  let currentCameraZoom = 1;
  let cameraFocusTimer = null;
  let mediaRecorder = null;
  let recordedChunks = [];
  let recordedApproxBytes = 0;
  let recordTimerInterval = null;
  let recordSeconds = 0;
  let capturedQueue = []; // [{ id, draftId, file, type: 'image'|'video', previewUrl }]
  let previewingQueueId = null;
  let sessionCaptureIds = []; // IDs en standbyItems capturados durante la sesión actual de cámara/video
  let sessionCaptureMode = 'photo'; // 'photo' | 'video'
  let sessionUsedNativeCamera = false;
  let pendingFinishAfterRecord = false;
  let recordedPosterBlob = null;
  const pendingCaptureSaves = new Set();

  // Acciones pendientes tras identificar invitado
  let pendingFilesBatch = null;
  let pendingReviewPublishIds = null;
  let pendingGalleryPublishFiles = null;
  let deferredInstallPrompt = null;

  // Referencias DOM
  const guestModal = document.getElementById('guestModal');
  const guestModalClose = document.getElementById('guestModalClose');
  const guestModalCurrentName = document.getElementById('guestModalCurrentName');
  const guestNameInput = document.getElementById('guestNameInput');
  const guestForm = document.getElementById('guestForm');
  const guestDisplayBadge = document.getElementById('guestDisplayBadge');
  const guestDisplayName = document.getElementById('guestDisplayName');
  const drawerGuestLabel = document.getElementById('drawerGuestLabel');
  const bannerGuestName = document.getElementById('bannerGuestName');
  const guestQuotaText = document.getElementById('guestQuotaText');
  const guestQuotaRemaining = document.getElementById('guestQuotaRemaining');
  const quotaProgressFill = document.getElementById('quotaProgressFill');
  const quotaSelectedFill = document.getElementById('quotaSelectedFill');
  const uploadClosedBanner = document.getElementById('uploadClosedBanner');
  const cameraOptionsGrid = document.getElementById('cameraOptionsGrid');

  const btnLivePhotoCamera = document.getElementById('btnLivePhotoCamera');
  const btnLiveVideoCamera = document.getElementById('btnLiveVideoCamera');
  const btnUploadFromDevice = document.getElementById('btnUploadFromDevice');
  const inputNativePhotoCamera = document.getElementById('inputNativePhotoCamera');
  const inputNativeVideoCamera = document.getElementById('inputNativeVideoCamera');
  const inputUploadDevice = document.getElementById('inputUploadDevice');

  const standbySection = document.getElementById('standbySection');
  const standbyTotalBadge = document.getElementById('standbyTotalBadge');
  const standbyToolbar = document.getElementById('standbyToolbar');
  const standbySelectionSummary = document.getElementById('standbySelectionSummary');
  const btnStandbyAutoSelect = document.getElementById('btnStandbyAutoSelect');
  const btnStandbyDeselectAll = document.getElementById('btnStandbyDeselectAll');
  const btnStandbyClearAll = document.getElementById('btnStandbyClearAll');
  const btnPublishStandby = document.getElementById('btnPublishStandby');
  const btnPublishStandbyLabel = document.getElementById('btnPublishStandbyLabel');
  const btnPublishStandbyCount = document.getElementById('btnPublishStandbyCount');
  const standbyGrid = document.getElementById('standbyGrid');
  const standbyEmpty = document.getElementById('standbyEmpty');

  const liveCameraModal = document.getElementById('liveCameraModal');
  const liveCamModeText = document.getElementById('liveCamModeText');
  const liveCamQuotaChip = document.getElementById('liveCamQuotaChip');
  const liveCamHint = document.getElementById('liveCamHint');
  const liveCamViewport = document.getElementById('liveCamViewport');
  const cameraVideo = document.getElementById('cameraVideo');
  const cameraCanvas = document.getElementById('cameraCanvas');
  const cameraFlash = document.getElementById('cameraFlash');
  const cameraFocusRing = document.getElementById('cameraFocusRing');
  const liveCamZoomBar = document.getElementById('liveCamZoomBar');
  const cameraRecBadge = document.getElementById('cameraRecBadge');
  const cameraRecTimer = document.getElementById('cameraRecTimer');
  const cameraRecLimitLabel = document.getElementById('cameraRecLimitLabel');
  const cameraPermissionOverlay = document.getElementById('cameraPermissionOverlay');
  const cameraPermTitle = document.getElementById('cameraPermTitle');
  const cameraPermMessage = document.getElementById('cameraPermMessage');
  const btnCameraPermClose = document.getElementById('btnCameraPermClose');
  const btnRetryCameraPermission = document.getElementById('btnRetryCameraPermission');
  const btnNativeCameraFallback = document.getElementById('btnNativeCameraFallback');
  const btnCameraPermCancel = document.getElementById('btnCameraPermCancel');
  const cameraItemPreview = document.getElementById('cameraItemPreview');
  const cameraItemPreviewImg = document.getElementById('cameraItemPreviewImg');
  const cameraItemPreviewVideo = document.getElementById('cameraItemPreviewVideo');
  const btnPreviewClose = document.getElementById('btnPreviewClose');
  const btnPreviewRemove = document.getElementById('btnPreviewRemove');
  const cameraCaptureTrayWrap = document.getElementById('cameraCaptureTrayWrap');
  const cameraCaptureTray = document.getElementById('cameraCaptureTray');
  const liveCamModeSwitch = document.getElementById('liveCamModeSwitch');
  const btnCamModePhoto = document.getElementById('btnCamModePhoto');
  const btnCamModeVideo = document.getElementById('btnCamModeVideo');
  const btnCameraShutter = document.getElementById('btnCameraShutter');
  const btnCameraRecord = document.getElementById('btnCameraRecord');
  const btnCameraTorch = document.getElementById('btnCameraTorch');
  const btnCameraFlip = document.getElementById('btnCameraFlip');
  const btnCameraClose = document.getElementById('btnCameraClose');
  const btnUploadCapturedBatch = document.getElementById('btnUploadCapturedBatch');
  const uploadBatchCount = document.getElementById('uploadBatchCount');

  const captureReviewModal = document.getElementById('captureReviewModal');
  const captureReviewTitle = document.getElementById('captureReviewTitle');
  const captureReviewSubtitle = document.getElementById('captureReviewSubtitle');
  const captureReviewToolbar = document.getElementById('captureReviewToolbar');
  const captureReviewCountText = document.getElementById('captureReviewCountText');
  const captureReviewGrid = document.getElementById('captureReviewGrid');
  const captureReviewEmpty = document.getElementById('captureReviewEmpty');
  const btnReviewCancelTop = document.getElementById('btnReviewCancelTop');
  const btnReviewSelectAll = document.getElementById('btnReviewSelectAll');
  const btnReviewDeselectAll = document.getElementById('btnReviewDeselectAll');
  const btnReviewEmptyRetake = document.getElementById('btnReviewEmptyRetake');
  const btnReviewCaptureMore = document.getElementById('btnReviewCaptureMore');
  const btnReviewCaptureMoreLabel = document.getElementById('btnReviewCaptureMoreLabel');
  const btnReviewSaveLater = document.getElementById('btnReviewSaveLater');
  const btnReviewPublishNow = document.getElementById('btnReviewPublishNow');
  const btnReviewPublishLabel = document.getElementById('btnReviewPublishLabel');

  const uploadProgress = document.getElementById('uploadProgress');
  const progressBarFill = document.getElementById('progressBarFill');
  const progressText = document.getElementById('progressText');

  const myUploadsGrid = document.getElementById('myUploadsGrid');
  const myUploadsEmpty = document.getElementById('myUploadsEmpty');
  const myUploadsPaginationFooter = document.getElementById('myUploadsPaginationFooter');
  const btnLoadMoreMyUploads = document.getElementById('btnLoadMoreMyUploads');
  const btnRefreshMyUploads = document.getElementById('btnRefreshMyUploads');

  const galleryGrid = document.getElementById('galleryGrid');
  const galleryEmpty = document.getElementById('galleryEmpty');
  const galleryLoadingState = document.getElementById('gallery-loading-state');
  let galleryPaginationFooter = document.getElementById('galleryPaginationFooter');
  let galleryLoadMoreIndicator = document.getElementById('galleryLoadMoreIndicator');
  let btnLoadMoreGallery = document.getElementById('btnLoadMoreGallery');
  let gallerySentinel = document.getElementById('gallerySentinel');
  const galleryTabs = document.querySelectorAll('.tab-btn');
  const btnRefreshGallery = document.getElementById('btnRefreshGallery');

  const guestbookForm = document.getElementById('guestbookForm');
  const guestbookAuthorInput = document.getElementById('gbAuthor');
  const guestbookMsgInput = document.getElementById('gbMessage');
  const btnBookWriteTab = document.getElementById('btnBookWriteTab');
  const btnBookReadTab = document.getElementById('btnBookReadTab');
  const btnGoToReadSignatures = document.getElementById('btnGoToReadSignatures');
  const bookWriteView = document.getElementById('bookWriteView');
  const bookReadView = document.getElementById('bookReadView');
  const gbBookCountPill = document.getElementById('gbBookCountPill');
  const bookFlipStage = document.getElementById('bookFlipStage');
  const bookPagesStack = document.getElementById('bookPagesStack');
  const bookFlipHostWrap = document.getElementById('bookFlipHostWrap');
  const bookSigModal = document.getElementById('bookSigModal');
  const bookSigModalClose = document.getElementById('bookSigModalClose');
  const bookSigModalBody = document.getElementById('bookSigModalBody');
  const bookSigningOverlay = document.getElementById('bookSigningOverlay');
  const bookSigningPath = document.getElementById('bookSigningPath');
  const bookSigningPen = document.getElementById('bookSigningPen');
  const bookSigningInkDot = document.getElementById('bookSigningInkDot');
  const bookSigningAuthorLabel = document.getElementById('bookSigningAuthorLabel');

  const lightbox = document.getElementById('gallery-lightbox');
  const lightboxMediaContainer = document.getElementById('lightboxMediaContainer');
  const lightboxImg = document.getElementById('lightboxImg');
  const lightboxVideo = document.getElementById('lightboxVideo');
  const lightboxHeartBurst = document.getElementById('lightboxHeartBurst');
  const lightboxClose = document.getElementById('lightboxClose');
  const lightboxPrev = document.getElementById('lightboxPrev');
  const lightboxNext = document.getElementById('lightboxNext');
  const lightboxAvatar = document.getElementById('lightboxAvatar');
  const lightboxCounter = document.getElementById('lightboxCounter');
  const lightboxAuthor = document.getElementById('lightboxAuthor');
  const lightboxTime = document.getElementById('lightboxTime');
  const lightboxLikeBtn = document.getElementById('lightboxLikeBtn');
  const lightboxLikesWrap = document.getElementById('lightboxLikesWrap');
  const lightboxLikeCount = document.getElementById('lightboxLikeCount');
  const lightboxLikesLabel = document.getElementById('lightboxLikesLabel');
  const lightboxStandbySelectBtn = document.getElementById('lightboxStandbySelectBtn');
  const lightboxStandbySelectLabel = document.getElementById('lightboxStandbySelectLabel');
  const lightboxDownloadBtn = document.getElementById('lightboxDownloadBtn');
  const lightboxDeleteBtn = document.getElementById('lightboxDeleteBtn');
  let currentLightboxItems = [];
  let currentLightboxIndex = 0;
  let currentLightboxSource = null;

  const toastContainer = document.getElementById('toastContainer');
  const orientationLockOverlay = document.getElementById('orientationLockOverlay');
  const appConfirmModal = document.getElementById('appConfirmModal');
  const appConfirmDialog = document.getElementById('appConfirmDialog');
  const appConfirmIcon = document.getElementById('appConfirmIcon');
  const appConfirmTitle = document.getElementById('appConfirmTitle');
  const appConfirmMsg = document.getElementById('appConfirmMsg');
  const appConfirmCancel = document.getElementById('appConfirmCancel');
  const appConfirmOk = document.getElementById('appConfirmOk');

  let isLandscapeLockActive = false;
  let savedPortraitScrollY = 0;

  // Utilidad segura contra HTML injection
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // =====================================================================
  // 1. PWA SERVICE WORKER, BLOQUEO HORIZONTAL EN MÓVIL Y TRANSICIONES
  // =====================================================================
  function isLandscapeAllowedContext() {
    const camOpen = Boolean(liveCameraModal && liveCameraModal.classList.contains('is-open'));
    const lbOpen = Boolean(lightbox && lightbox.classList.contains('active'));
    const fsOpen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    return camOpen || lbOpen || fsOpen;
  }

  function isPhoneInLandscape() {
    const isCoarsePointer = Boolean(
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
      navigator.maxTouchPoints > 0
    );
    if (!isCoarsePointer) return false;

    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    if (vw <= vh) return false;

    // Evitar falsos positivos cuando el teclado virtual encoge la pantalla en vertical
    if (vw < 520) return false;

    const shortestScreenSide = Math.min(window.screen.width || vw, window.screen.height || vh);
    if (shortestScreenSide > 560 || vh > 540) return false;

    if (window.screen && window.screen.orientation && typeof window.screen.orientation.type === 'string') {
      return window.screen.orientation.type.startsWith('landscape');
    }
    if (typeof window.orientation === 'number') {
      return Math.abs(window.orientation) === 90;
    }
    return true;
  }

  function shouldFreezeLayoutForLandscape() {
    return isLandscapeLockActive || (!isLandscapeAllowedContext() && isPhoneInLandscape());
  }

  function tryLockPortraitOrientation() {
    if (isLandscapeAllowedContext()) return;
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.lock === 'function') {
      window.screen.orientation.lock('portrait-primary').catch(() => {
        window.screen.orientation.lock('portrait').catch(() => {});
      });
    }
  }

  function tryUnlockOrientation() {
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.unlock === 'function') {
      try {
        window.screen.orientation.unlock();
      } catch (e) {}
    }
  }

  function syncOrientationLock() {
    const allowed = isLandscapeAllowedContext();
    document.documentElement.classList.toggle('allow-landscape-mode', allowed);

    const shouldLock = !allowed && isPhoneInLandscape();
    const wasLocked = isLandscapeLockActive;
    isLandscapeLockActive = shouldLock;

    document.documentElement.classList.toggle('is-landscape-locked', shouldLock);
    if (orientationLockOverlay) {
      orientationLockOverlay.setAttribute('aria-hidden', shouldLock ? 'false' : 'true');
    }

    if (shouldLock && !wasLocked) {
      savedPortraitScrollY = window.scrollY || window.pageYOffset || 0;
    } else if (!shouldLock && wasLocked) {
      setTimeout(() => {
        syncAppViewportHeight();
        if (!document.documentElement.classList.contains('home-no-scroll')) {
          window.scrollTo(0, savedPortraitScrollY);
        }
        window.dispatchEvent(new CustomEvent('boda:portrait-restored'));
      }, 90);
    }
  }

  function updateLandscapeAllowance() {
    if (isLandscapeAllowedContext()) {
      tryUnlockOrientation();
    } else {
      tryLockPortraitOrientation();
    }
    syncOrientationLock();
  }

  function isPwaStandalone() {
    return Boolean(
      (window.matchMedia && (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches
      )) ||
      window.navigator.standalone === true
    );
  }

  function isVisualZoomed() {
    return Boolean(window.visualViewport && typeof window.visualViewport.scale === 'number' && Math.abs(window.visualViewport.scale - 1) > 0.02);
  }

  function syncAppViewportHeight() {
    if (shouldFreezeLayoutForLandscape()) return;
    const isHome = Boolean(document.body && document.body.classList.contains('page-home'));
    if (isHome && isVisualZoomed()) return;
    const standalone = isPwaStandalone();
    document.documentElement.classList.toggle('is-pwa-standalone', standalone);
    const vvH = (window.visualViewport && window.visualViewport.height)
      ? Math.round(window.visualViewport.height)
      : 0;
    const h = standalone
      ? Math.max(window.innerHeight || 0, document.documentElement.clientHeight || 0, vvH)
      : (isHome ? (window.innerHeight || vvH) : (vvH || window.innerHeight));
    if (h > 0) {
      document.documentElement.style.setProperty('--app-height', `${h}px`);
    }
  }

  function initHomeZoomLock() {
    if (!document.body || !document.body.classList.contains('page-home')) return;

    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key;
      if (k === '+' || k === '-' || k === '=' || k === '_' || k === '0' || e.code === 'NumpadAdd' || e.code === 'NumpadSubtract' || e.code === 'Numpad0') {
        e.preventDefault();
      }
    });

    ['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
      document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
    });

    document.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });

    document.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });

    let lastTouchEnd = 0;
    document.addEventListener('touchend', (e) => {
      const now = Date.now();
      if (now - lastTouchEnd <= 300) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    }, { passive: false });
  }

  function initPWA() {
    document.documentElement.classList.toggle('is-pwa-standalone', isPwaStandalone());
    syncOrientationLock();
    tryLockPortraitOrientation();
    syncAppViewportHeight();
    initHomeZoomLock();

    const handleViewportUpdate = () => {
      syncOrientationLock();
      syncAppViewportHeight();
    };

    window.addEventListener('resize', handleViewportUpdate);
    window.addEventListener('pageshow', handleViewportUpdate);
    window.addEventListener('orientationchange', () => {
      syncOrientationLock();
      setTimeout(handleViewportUpdate, 120);
    });
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.addEventListener === 'function') {
      window.screen.orientation.addEventListener('change', () => {
        syncOrientationLock();
        setTimeout(handleViewportUpdate, 100);
      });
    }
    document.addEventListener('fullscreenchange', updateLandscapeAllowance);
    document.addEventListener('webkitfullscreenchange', updateLandscapeAllowance);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleViewportUpdate);
    }
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      });
    }

    const installBtn = document.getElementById('pwaInstallBtn');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installBtn) installBtn.style.display = 'flex';
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice.catch(() => {});
        deferredInstallPrompt = null;
        installBtn.style.display = 'none';
      });
    }

    // Transiciones suaves tipo App al navegar entre vistas internas usando el preloader del logo
    document.querySelectorAll('a.app-nav-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        const href = link.getAttribute('href');
        if (!href || href.startsWith('#') || link.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey) {
          return;
        }
        const targetUrl = new URL(href, window.location.origin);
        if (targetUrl.origin !== window.location.origin) return;
        if (targetUrl.pathname === window.location.pathname && !targetUrl.hash) {
          e.preventDefault();
          closeMobileDrawer();
          return;
        }
        e.preventDefault();
        closeMobileDrawer();
        if (showPreloaderForNavigation()) {
          const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          setTimeout(() => {
            window.location.href = targetUrl.href;
          }, reducedMotion ? 0 : 60);
        } else {
          document.body.classList.add('app-page-leave');
          setTimeout(() => {
            window.location.href = targetUrl.href;
          }, 160);
        }
      });
    });

    // Asegurar visibilidad si el usuario vuelve con el botón "Atrás" (bfcache)
    window.addEventListener('pageshow', (event) => {
      document.body.classList.remove('app-page-leave');
      if (event.persisted) {
        runPreloaderEnter(40);
      }
    });
  }

  // =====================================================================
  // 2. MENÚ HAMBURGUESA MÓVIL (DRAWER DESPLEGABLE)
  // =====================================================================
  const navHamburgerBtn = document.getElementById('navHamburgerBtn');
  const mobileDrawer = document.getElementById('mobileDrawer');
  const mobileDrawerBackdrop = document.getElementById('mobileDrawerBackdrop');
  const mobileDrawerClose = document.getElementById('mobileDrawerClose');
  const drawerProfileBtn = document.getElementById('drawerProfileBtn');

  function openMobileDrawer() {
    if (!mobileDrawer) return;
    mobileDrawer.classList.add('is-open');
    mobileDrawer.setAttribute('aria-hidden', 'false');
    if (mobileDrawerBackdrop) {
      mobileDrawerBackdrop.classList.add('is-open');
      mobileDrawerBackdrop.setAttribute('aria-hidden', 'false');
    }
    if (navHamburgerBtn) {
      navHamburgerBtn.classList.add('is-open');
      navHamburgerBtn.setAttribute('aria-expanded', 'true');
    }
    document.body.style.overflow = 'hidden';
  }

  function closeMobileDrawer() {
    if (!mobileDrawer) return;
    mobileDrawer.classList.remove('is-open');
    mobileDrawer.setAttribute('aria-hidden', 'true');
    if (mobileDrawerBackdrop) {
      mobileDrawerBackdrop.classList.remove('is-open');
      mobileDrawerBackdrop.setAttribute('aria-hidden', 'true');
    }
    if (navHamburgerBtn) {
      navHamburgerBtn.classList.remove('is-open');
      navHamburgerBtn.setAttribute('aria-expanded', 'false');
    }
    document.body.style.overflow = '';
  }

  if (navHamburgerBtn) {
    navHamburgerBtn.addEventListener('click', () => {
      if (mobileDrawer && mobileDrawer.classList.contains('is-open')) {
        closeMobileDrawer();
      } else {
        openMobileDrawer();
      }
    });
  }
  if (mobileDrawerClose) mobileDrawerClose.addEventListener('click', closeMobileDrawer);
  if (mobileDrawerBackdrop) mobileDrawerBackdrop.addEventListener('click', closeMobileDrawer);
  if (drawerProfileBtn) {
    drawerProfileBtn.addEventListener('click', () => {
      closeMobileDrawer();
      promptGuestName(true);
    });
  }

  // =====================================================================
  // 3. PRELOADER CON MONOGRAMA M&R (EN CADA CARGA Y CAMBIO DE VISTA)
  // =====================================================================
  const PRELOADER_CIRCUMFERENCE = 1320;
  let preloaderInterval = null;
  let preloaderSafetyTimer = null;
  let preloaderHideTimer = null;
  let preloaderProgress = 0;
  let preloaderDismissed = false;
  let preloaderNavigating = false;
  let preloaderEventsBound = false;

  function clearPreloaderTimers() {
    if (preloaderInterval) {
      clearInterval(preloaderInterval);
      preloaderInterval = null;
    }
    if (preloaderSafetyTimer) {
      clearTimeout(preloaderSafetyTimer);
      preloaderSafetyTimer = null;
    }
    if (preloaderHideTimer) {
      clearTimeout(preloaderHideTimer);
      preloaderHideTimer = null;
    }
  }

  function setPreloaderProgress(val, instant) {
    const ringCircle = document.getElementById('preloader-ring-circle');
    const percentageText = document.getElementById('preloader-percentage');
    preloaderProgress = Math.min(100, Math.max(0, val));
    if (percentageText) percentageText.textContent = `${Math.round(preloaderProgress)}%`;
    if (ringCircle) {
      if (instant) {
        const prevTransition = ringCircle.style.transition;
        ringCircle.style.transition = 'none';
        ringCircle.style.strokeDashoffset = String(PRELOADER_CIRCUMFERENCE - (preloaderProgress / 100) * PRELOADER_CIRCUMFERENCE);
        void ringCircle.getBoundingClientRect();
        ringCircle.style.transition = prevTransition || '';
      } else {
        ringCircle.style.strokeDashoffset = String(PRELOADER_CIRCUMFERENCE - (preloaderProgress / 100) * PRELOADER_CIRCUMFERENCE);
      }
    }
  }

  function dismissPreloader() {
    const preloader = document.getElementById('interactive-preloader');
    if (!preloader || preloaderDismissed) return;
    preloaderDismissed = true;
    preloaderNavigating = false;
    clearPreloaderTimers();
    setPreloaderProgress(100, false);
    preloader.classList.add('is-hidden');
    preloader.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('loading');
    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    preloaderHideTimer = setTimeout(() => {
      if (preloaderDismissed) {
        preloader.style.display = 'none';
      }
    }, reducedMotion ? 0 : 300);
  }

  function showPreloaderForNavigation() {
    const preloader = document.getElementById('interactive-preloader');
    if (!preloader) return false;
    clearPreloaderTimers();
    preloaderDismissed = false;
    preloaderNavigating = true;
    try {
      sessionStorage.setItem('boda_mr_route_nav', '1');
    } catch (_) {}

    setPreloaderProgress(0, true);
    preloader.style.display = 'flex';
    preloader.setAttribute('aria-hidden', 'false');
    document.body.classList.add('loading');
    void preloader.offsetWidth;
    preloader.classList.remove('is-hidden');

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion) {
      preloaderInterval = setInterval(() => {
        if (!preloaderNavigating) {
          clearInterval(preloaderInterval);
          preloaderInterval = null;
          return;
        }
        if (preloaderProgress < 68) {
          setPreloaderProgress(preloaderProgress + (preloaderProgress < 35 ? 14 : 6), false);
        }
      }, 65);
    } else {
      setPreloaderProgress(45, true);
    }
    return true;
  }

  function runPreloaderEnter(forcedStart) {
    const preloader = document.getElementById('interactive-preloader');
    if (!preloader) return;
    clearPreloaderTimers();
    preloaderDismissed = false;
    preloaderNavigating = false;

    let fromRouteNav = false;
    try {
      fromRouteNav = sessionStorage.getItem('boda_mr_route_nav') === '1';
      sessionStorage.removeItem('boda_mr_route_nav');
    } catch (_) {}

    const startVal = typeof forcedStart === 'number' ? forcedStart : (fromRouteNav ? 45 : 0);
    preloader.style.display = 'flex';
    preloader.classList.remove('is-hidden');
    preloader.setAttribute('aria-hidden', 'false');
    document.body.classList.add('loading');
    setPreloaderProgress(startVal, true);

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setPreloaderProgress(100, true);
      preloaderSafetyTimer = setTimeout(dismissPreloader, 70);
      return;
    }

    preloaderInterval = setInterval(() => {
      if (preloaderDismissed || preloaderNavigating) {
        clearInterval(preloaderInterval);
        preloaderInterval = null;
        return;
      }
      setPreloaderProgress(preloaderProgress + (preloaderProgress < 75 ? 28 : 20), false);
      if (preloaderProgress >= 100) {
        clearInterval(preloaderInterval);
        preloaderInterval = null;
        preloaderSafetyTimer = setTimeout(dismissPreloader, 45);
      }
    }, 32);

    preloaderSafetyTimer = setTimeout(dismissPreloader, fromRouteNav ? 240 : 340);
  }

  function initPreloader() {
    const preloader = document.getElementById('interactive-preloader');
    if (!preloader) return;

    if (!preloaderEventsBound) {
      preloaderEventsBound = true;
      const skipBtn = document.getElementById('pl-skip-btn');
      if (skipBtn) {
        skipBtn.addEventListener('click', (e) => {
          e.preventDefault();
          if (!preloaderNavigating) dismissPreloader();
        });
      }
      preloader.addEventListener('click', (e) => {
        if (!preloaderNavigating && e.target === preloader) {
          dismissPreloader();
        }
      });
    }

    runPreloaderEnter();
  }

  // =====================================================================
  // 4. PORTADA HOME: SLIDESHOW TENUE DE FOTOS + LLUVIA SUAVE DE PÉTALOS
  // =====================================================================
  function initHeroSlideshow() {
    const container = document.getElementById('heroSlideshow');
    if (!container) return;
    const slides = Array.from(container.querySelectorAll('.hero-slide'));
    if (slides.length <= 1) return;

    let current = 0;
    setInterval(() => {
      if (document.hidden) return;
      slides[current].classList.remove('is-active');
      current = (current + 1) % slides.length;
      slides[current].classList.add('is-active');
    }, 5400);
  }

  function initFallingPetals() {
    const canvas = document.getElementById('petalsCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    // Valores predeterminados de petalos_preview.html, sin los controles de demostracion.
    const config = () => ({ count: 36, opacity: .70, wind: .60, speed: 1 });
    const range = (a, b) => a + Math.random() * (b - a);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let w=1,h=1,dpr=1,particles=[],running=false,raf=null,last=0,elapsed=0;
  function seed(top=false){
   const z=Math.pow(Math.random(),.75);
   return {x:range(-30,w+30),y:top?range(-h,0):range(-25,h+25),z,base:range(4.6,10.8)*(0.65+z*.9),
     fall:range(16,42)*(0.65+z*.8),drift:range(-9,9),swing:range(10,37),frequency:range(.28,.78),
     phase:range(0,Math.PI*2),spin:range(.75,2.4)*(Math.random()<.5?-1:1),tilt:range(-.9,.9),
     turn:range(0,Math.PI*2),alpha:range(.37,.82),hue:range(-1,1),focal:z>.84&&Math.random()<.62?range(.8,2):0};
  }
  function fit(){
   if (shouldFreezeLayoutForLandscape() || isVisualZoomed()) return;
   const r=canvas.getBoundingClientRect();const ow=w,oh=h;w=Math.max(1,r.width);h=Math.max(1,r.height);
   dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
   particles.forEach(p=>{p.x=p.x*w/Math.max(1,ow);p.y=p.y*h/Math.max(1,oh)});
  }
  const targetCount=()=>Math.round(config().count*(w<600?.72:1));
  function adjust(){let n=targetCount();while(particles.length<n)particles.push(seed());if(particles.length>n)particles.length=n;}
  function paintPetal(p,t,opacity){
   const flip=Math.cos(p.turn + t*p.spin*1.35);
   const foreshorten=.22+.78*Math.abs(flip);
   const roll=Math.sin(p.turn*.68+t*p.spin*.83)*.55;
   const size=p.base*(.83+.17*Math.sin(t+p.phase));
   ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.tilt+roll);
   ctx.scale(flip<0?-foreshorten:foreshorten,1);
   const a=p.alpha*opacity*(.84+.16*Math.sin(t*1.2+p.phase));
   ctx.globalAlpha=Math.max(0,Math.min(.95,a));
   if(p.focal){ctx.shadowColor='rgba(255,194,212,.55)';ctx.shadowBlur=p.focal*6;}
   const grad=ctx.createLinearGradient(0,-size,0,size);
   grad.addColorStop(0,p.hue<-.3?'#fff0ed':'#ffe8ec');
   grad.addColorStop(.46,p.hue>.35?'#f8bacd':'#f8cbd5');
   grad.addColorStop(1,p.hue<-.3?'#d88fa4':'#e3a2b8');
   ctx.fillStyle=grad;ctx.beginPath();
   ctx.moveTo(0,-size*.92);
   ctx.bezierCurveTo(size*.42,-size*1.2,size*.91,-size*.43,size*.85,size*.09);
   ctx.bezierCurveTo(size*.76,size*.54,size*.28,size*.96,0,size*.96);
   ctx.bezierCurveTo(-size*.3,size*.97,-size*.94,size*.53,-size*.8,-size*.05);
   ctx.bezierCurveTo(-size*.68,-size*.57,-size*.27,-size*1.16,0,-size*.92);
   ctx.closePath();ctx.fill();
   ctx.shadowBlur=0;ctx.strokeStyle='rgba(183,95,133,.14)';ctx.lineWidth=.45;ctx.beginPath();
   ctx.moveTo(0,size*.72);ctx.quadraticCurveTo(size*.13,-size*.03,0,-size*.73);ctx.stroke();ctx.restore();
  }
  function frame(ts){
   if(!running)return;
   const dt=Math.min(.045,Math.max(0,(ts-(last||ts))/1000));last=ts;elapsed+=dt;
   ctx.clearRect(0,0,w,h);const c=config();
   for(let i=0;i<particles.length;i++){
    const p=particles[i];
    p.y+=p.fall*c.speed*dt;
    const gust=Math.sin(elapsed*.31+p.phase*.7)*13+Math.sin(elapsed*.79+p.phase)*5;
    p.x+=(p.drift+c.wind*(7+gust)+Math.cos(elapsed*p.frequency*2*Math.PI+p.phase)*p.swing*.73)*dt*c.speed;
    p.tilt+=Math.sin(elapsed*.34+p.phase)*.0009;
    if(p.y>h+38||p.x>w+100||p.x<-100){particles[i]=seed(true);particles[i].y=range(-55,-5);}
    paintPetal(p,elapsed,c.opacity);
   }
   raf=requestAnimationFrame(frame);
  }

    function syncPlayback() {
      cancelAnimationFrame(raf);
      raf = null;
      last = 0;
      running = !reduceMotion.matches && !document.hidden;
      if (running) raf = requestAnimationFrame(frame);
      else if (reduceMotion.matches) ctx.clearRect(0, 0, w, h);
    }
    function resizePetals() {
      fit(); adjust();
      if (!running) ctx.clearRect(0, 0, w, h);
    }
    reduceMotion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
    window.addEventListener('resize', resizePetals);
    window.addEventListener('boda:portrait-restored', resizePetals);
    window.addEventListener('pagehide', () => { running = false; cancelAnimationFrame(raf); raf = null; });
    window.addEventListener('pageshow', syncPlayback);
    fit(); adjust(); syncPlayback();
  }

  // =====================================================================
  // 5. NOTIFICACIONES TOAST Y ALERTAS DE CONFIRMACIÓN ELEGANTES
  // =====================================================================
  function dismissToast(toast) {
    if (!toast || toast.dataset.dismissing === '1') return;
    toast.dataset.dismissing = '1';
    if (toast._timerId) {
      clearTimeout(toast._timerId);
      toast._timerId = null;
    }
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 310);
  }

  function showToast(message, type = 'info', title = '', options = {}) {
    if (!toastContainer) return null;

    const validTypes = ['success', 'error', 'warning', 'info'];
    const safeType = validTypes.includes(type) ? type : 'info';
    const defaultDuration = safeType === 'error' ? 5200 : safeType === 'warning' ? 4600 : 4000;
    const duration = Number(options.duration) > 0 ? Number(options.duration) : defaultDuration;

    // Limitar a máximo 3 notificaciones visibles simultáneamente
    const activeToasts = Array.from(toastContainer.querySelectorAll('.toast-item:not(.is-leaving)'));
    while (activeToasts.length >= 3) {
      dismissToast(activeToasts.shift());
    }

    const icons = {
      success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>',
      error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
      warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
      info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"></path></svg>'
    };

    const defaultTitles = {
      success: '¡Listo!',
      error: 'Algo salió mal',
      warning: 'Atención',
      info: 'Boda M&R'
    };

    const toast = document.createElement('div');
    toast.className = `toast-item toast toast-${safeType} ${safeType}`;
    toast.setAttribute('role', safeType === 'error' || safeType === 'warning' ? 'alert' : 'status');
    toast.style.setProperty('--toast-duration', `${duration}ms`);

    const heading = title || defaultTitles[safeType];
    toast.innerHTML = `
      <div class="toast-icon" aria-hidden="true">${icons[safeType]}</div>
      <div class="toast-content">
        <div class="toast-title">${escapeHtml(heading)}</div>
        <div class="toast-msg">${escapeHtml(message)}</div>
      </div>
      <button type="button" class="toast-close" aria-label="Cerrar notificación">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </button>
      <div class="toast-progress" aria-hidden="true"><div class="toast-progress-bar"></div></div>
    `;

    // Temporizador con pausa al pasar el cursor o tocar
    let remaining = duration;
    let startedAt = Date.now();

    const startTimer = () => {
      startedAt = Date.now();
      toast.classList.remove('is-paused');
      toast._timerId = setTimeout(() => dismissToast(toast), remaining);
    };

    const pauseTimer = () => {
      if (!toast._timerId) return;
      clearTimeout(toast._timerId);
      toast._timerId = null;
      remaining = Math.max(400, remaining - (Date.now() - startedAt));
      toast.classList.add('is-paused');
    };

    toast.addEventListener('mouseenter', pauseTimer);
    toast.addEventListener('mouseleave', () => {
      if (toast.dataset.dismissing !== '1') startTimer();
    });

    const closeBtn = toast.querySelector('.toast-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dismissToast(toast);
      });
    }

    // Deslizar hacia arriba o a la derecha en móvil para cerrar
    let touchStartX = 0;
    let touchStartY = 0;
    toast.addEventListener('touchstart', (e) => {
      if (!e.touches || !e.touches[0]) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      pauseTimer();
    }, { passive: true });

    toast.addEventListener('touchend', (e) => {
      if (!e.changedTouches || !e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (dx > 55 || dy < -32) {
        dismissToast(toast);
      } else if (toast.dataset.dismissing !== '1') {
        startTimer();
      }
    }, { passive: true });

    toastContainer.appendChild(toast);
    startTimer();
    return toast;
  }

  window.showToast = showToast;

  // Modal de Confirmación Elegante (Reemplaza window.confirm)
  let activeConfirmResolve = null;

  function closeConfirmDialog(result) {
    if (!appConfirmModal) return;
    appConfirmModal.classList.remove('active');
    appConfirmModal.setAttribute('aria-hidden', 'true');
    const resolve = activeConfirmResolve;
    activeConfirmResolve = null;
    if (typeof resolve === 'function') resolve(Boolean(result));
  }

  function showConfirmDialog(options = {}) {
    const {
      title = '¿Confirmar acción?',
      message = '',
      confirmText = 'Confirmar',
      cancelText = 'Cancelar',
      variant = 'danger'
    } = typeof options === 'string' ? { message: options } : options;

    if (!appConfirmModal || !appConfirmDialog) {
      return Promise.resolve(window.confirm(message || title));
    }

    if (activeConfirmResolve) {
      closeConfirmDialog(false);
    }

    const icons = {
      danger: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>',
      warning: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
      info: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
      success: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>'
    };

    const safeVariant = icons[variant] ? variant : 'danger';
    appConfirmDialog.className = `app-confirm-dialog is-${safeVariant}`;
    if (appConfirmIcon) appConfirmIcon.innerHTML = icons[safeVariant];
    if (appConfirmTitle) appConfirmTitle.textContent = title;
    if (appConfirmMsg) appConfirmMsg.textContent = message;
    if (appConfirmCancel) appConfirmCancel.textContent = cancelText;
    if (appConfirmOk) appConfirmOk.textContent = confirmText;

    appConfirmModal.classList.add('active');
    appConfirmModal.setAttribute('aria-hidden', 'false');

    if (appConfirmCancel) {
      setTimeout(() => appConfirmCancel.focus(), 60);
    }

    return new Promise((resolve) => {
      activeConfirmResolve = resolve;
    });
  }

  if (appConfirmCancel) {
    appConfirmCancel.addEventListener('click', () => closeConfirmDialog(false));
  }
  if (appConfirmOk) {
    appConfirmOk.addEventListener('click', () => closeConfirmDialog(true));
  }
  if (appConfirmModal) {
    appConfirmModal.addEventListener('click', (e) => {
      if (e.target === appConfirmModal) closeConfirmDialog(false);
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && appConfirmModal && appConfirmModal.classList.contains('active')) {
      e.preventDefault();
      closeConfirmDialog(false);
    }
  });

  window.showConfirmDialog = showConfirmDialog;

  // =====================================================================
  // 6. SESIÓN, FECHA LÍMITE DE SUBIDA Y CUPO DEL INVITADO
  // =====================================================================
  function isUploadClosed() {
    if (serverUploadsClosed) return true;
    if (Number.isFinite(uploadDeadlineMs) && Date.now() > uploadDeadlineMs) {
      return true;
    }
    return false;
  }

  function applyUploadClosedUI() {
    const closed = isUploadClosed();
    if (!closed) return;

    document.body.classList.add('is-uploads-closed');
    if (uploadClosedBanner) uploadClosedBanner.style.display = 'flex';
    if (cameraOptionsGrid) cameraOptionsGrid.style.display = 'none';
    if (standbySection) standbySection.style.display = 'none';
    if (btnLivePhotoCamera) btnLivePhotoCamera.disabled = true;
    if (btnLiveVideoCamera) btnLiveVideoCamera.disabled = true;
    if (btnUploadFromDevice) btnUploadFromDevice.disabled = true;
    if (btnPublishStandby) btnPublishStandby.disabled = true;

    document.querySelectorAll('[data-upload-cta="1"]').forEach((el) => {
      el.style.display = 'none';
    });

    if (liveCameraModal && liveCameraModal.classList.contains('is-open')) {
      closeLiveCamera();
    }
    if (captureReviewModal && captureReviewModal.classList.contains('is-open')) {
      closeCaptureReview({ silent: true });
    }
  }

  function syncUploadDeadlineFromApi(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.upload_deadline === 'string' && data.upload_deadline) {
      const parsed = Date.parse(data.upload_deadline);
      if (Number.isFinite(parsed)) uploadDeadlineMs = parsed;
    }
    if (data.uploads_closed === true) {
      serverUploadsClosed = true;
    }
    applyUploadClosedUI();
  }

  function getUploadedCount() {
    return currentGuest ? Number(currentGuest.item_count || 0) : 0;
  }

  function getUploadedVideoCount() {
    return currentGuest ? Number(currentGuest.video_count || 0) : 0;
  }

  function getSelectedStandbyItems() {
    return standbyItems.filter((item) => item.selected);
  }

  function getSelectedStandbyVideoCount() {
    return standbyItems.filter((item) => item.selected && item.type === 'video').length;
  }

  function updateQuotaUI() {
    const count = getUploadedCount();
    const vidCount = getUploadedVideoCount();
    const selectedCount = getSelectedStandbyItems().length;
    const countLabel = count === 1 ? 'recuerdo publicado' : 'recuerdos publicados';
    const vidSuffix = vidCount > 0 ? ` (${vidCount} ${vidCount === 1 ? 'video' : 'videos'})` : '';

    if (guestQuotaText) {
      if (selectedCount > 0) {
        guestQuotaText.textContent = `${count} ${countLabel}${vidSuffix} · ${selectedCount} ${selectedCount === 1 ? 'elegido' : 'elegidos'}`;
      } else {
        guestQuotaText.textContent = `${count} ${countLabel}${vidSuffix}`;
      }
    }
    if (guestQuotaRemaining) {
      guestQuotaRemaining.textContent = isUploadClosed()
        ? 'Subidas cerradas (21 dic 2026)'
        : 'Fotos y videos sin límite';
    }
    if (quotaProgressFill) quotaProgressFill.style.width = '0%';
    if (quotaSelectedFill) {
      quotaSelectedFill.style.left = '0%';
      quotaSelectedFill.style.width = '0%';
    }

    if (liveCamQuotaChip) {
      liveCamQuotaChip.textContent = `En espera: ${standbyItems.length}`;
    }

    applyUploadClosedUI();
  }

  function getSavedGuestToken() {
    const cookie = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('guest_token='));
    if (cookie) { try { return decodeURIComponent(cookie.slice(12)); } catch (error) {} }
    try { return localStorage.getItem('mr_guest_token') || ''; } catch (error) { return ''; }
  }

  async function checkGuestSession() {
    if (!guestModal) return;
    const savedToken = getSavedGuestToken();
    try {
      const res = await fetch('/api/auth/guest-me', {
        credentials: 'same-origin',
        headers: savedToken ? { 'X-Guest-Token': savedToken } : {}
      });
      const data = await res.json();
      syncUploadDeadlineFromApi(data);
      if (res.ok && data.success && data.guest) {
        setGuestSession(data.guest, { isRestore: true });
      } else if (res.status === 401) {
        try { localStorage.removeItem('mr_guest_token'); localStorage.removeItem('mr_guest_name'); } catch (error) {}
        updateQuotaUI();
        if (myUploadsGrid) renderMyUploads([]);
        promptGuestName(false);
      } else {
        updateQuotaUI();
        if (!savedToken) promptGuestName(false);
        showToast('No se pudo comprobar tu perfil. Intenta de nuevo cuando tengas conexión.', 'warning', 'Perfil pendiente');
      }
    } catch (error) {
      updateQuotaUI();
      if (!savedToken) promptGuestName(false);
      // No borrar un perfil guardado ante una falla temporal de conexion.
    }
  }

  function promptGuestName(canClose = true) {
    if (!guestModal) return;
    const existingName = localStorage.getItem('mr_guest_name') || (currentGuest ? currentGuest.name : '');
    if (guestNameInput && existingName) {
      guestNameInput.value = existingName;
    }
    if (guestModalCurrentName) {
      const infoWrap = guestModalCurrentName.closest('.modal-current-info');
      if (existingName) {
        guestModalCurrentName.textContent = existingName;
        if (infoWrap) infoWrap.style.display = 'block';
      } else if (infoWrap) {
        infoWrap.style.display = 'none';
      }
    }
    if (guestModalClose) {
      guestModalClose.style.display = canClose ? 'grid' : 'none';
    }
    guestModal.dataset.required = canClose ? 'false' : 'true';
    guestModal.classList.add('active');
    setTimeout(() => {
      if (guestNameInput) guestNameInput.focus();
    }, 150);
  }

  function closeGuestModal() {
    if (guestModal && guestModal.dataset.required === 'true') return;
    if (guestModal) guestModal.classList.remove('active');
  }

  window.promptGuestName = promptGuestName;
  window.closeGuestModal = closeGuestModal;

  if (guestModalClose) guestModalClose.addEventListener('click', closeGuestModal);
  if (guestModal) {
    guestModal.addEventListener('click', (e) => {
      if (e.target === guestModal) closeGuestModal();
    });
  }

  function setGuestSession(guest, options = {}) {
    currentGuest = guest;
    try {
      localStorage.setItem('mr_guest_token', guest.token);
      localStorage.setItem('mr_guest_name', guest.name);
    } catch (error) {}
    if (guestModal) guestModal.dataset.required = 'false';

    if (guestModal) guestModal.classList.remove('active');
    if (guestDisplayName) guestDisplayName.textContent = guest.name;
    if (guestDisplayBadge) guestDisplayBadge.style.display = 'inline-flex';
    if (drawerGuestLabel) drawerGuestLabel.textContent = `Perfil: ${guest.name}`;
    if (bannerGuestName) bannerGuestName.textContent = guest.name;
    if (guestbookAuthorInput && !guestbookAuthorInput.value) {
      guestbookAuthorInput.value = guest.name;
    }

    reconcileStandbySelectionWithQuota();
    updateQuotaUI();
    if (standbyGrid) renderStandbyGrid();

    // Ejecutar publicación pendiente si el usuario se identificó al pulsar Publicar
    if (pendingReviewPublishIds && pendingReviewPublishIds.length > 0) {
      const ids = pendingReviewPublishIds.slice();
      pendingReviewPublishIds = null;
      const itemsToPublish = ids
        .map((id) => standbyItems.find((x) => x.id === id))
        .filter(Boolean);
      closeCaptureReview({ silent: true, clearSession: true });
      if (itemsToPublish.length > 0) {
        publishStandbyItems(itemsToPublish, { skipConfirm: true });
      }
    } else if (pendingGalleryPublishFiles && pendingGalleryPublishFiles.length > 0) {
      const files = pendingGalleryPublishFiles;
      pendingGalleryPublishFiles = null;
      publishDirectFiles(files);
    } else if (pendingPublishStandby) {
      pendingPublishStandby = false;
      publishSelectedStandby();
    } else if (pendingFilesBatch && pendingFilesBatch.length > 0) {
      const batch = pendingFilesBatch;
      pendingFilesBatch = null;
      addFilesToStandby(batch, { scrollToStandby: true });
    }

    const isRestore = Boolean(options && options.isRestore);
    if (galleryGrid && (!isRestore || galleryLastGuestToken !== guest.token || currentFilter === 'my')) {
      loadGallery(false);
    }
    if (myUploadsGrid) loadMyUploads();
  }

  if (guestForm) {
    let isSubmittingGuestForm = false;
    const guestSubmitBtn = guestForm.querySelector('button[type="submit"]');

    guestForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isSubmittingGuestForm) return;
      const name = guestNameInput ? guestNameInput.value.trim() : '';
      if (!name) {
        showToast('Por favor escribe tu nombre para continuar.', 'warning', 'Falta tu nombre');
        return;
      }

      isSubmittingGuestForm = true;
      if (guestSubmitBtn) guestSubmitBtn.disabled = true;

      const existingToken = getSavedGuestToken();
      try {
        const res = await fetch('/api/auth/guest-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, token: existingToken })
        });
        const data = await res.json();
        syncUploadDeadlineFromApi(data);
        if (data.success && data.guest) {
          setGuestSession(data.guest);
        } else {
          showToast(data.error || 'No se pudo guardar tu perfil.', 'error', 'No se pudo guardar');
        }
      } catch (err) {
        showToast('Error de conexión con el servidor.', 'error', 'Sin conexión');
      } finally {
        isSubmittingGuestForm = false;
        if (guestSubmitBtn) guestSubmitBtn.disabled = false;
      }
    });
  }

  // =====================================================================
  // 7. OPTIMIZACIÓN FRONTEND (WebP 1920px + Thumb 400px) Y VALIDACIÓN VIDEO
  // =====================================================================
  let cachedWebPEncodeSupport = null;

  function supportsWebPEncoding() {
    if (cachedWebPEncodeSupport !== null) return cachedWebPEncodeSupport;
    try {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      const dataUrl = c.toDataURL('image/webp');
      cachedWebPEncodeSupport = typeof dataUrl === 'string' && dataUrl.startsWith('data:image/webp');
    } catch (e) {
      cachedWebPEncodeSupport = false;
    }
    return cachedWebPEncodeSupport;
  }

  function getTargetImageFormat() {
    // WebP nativo en Android/Chrome/Firefox/Edge/Desktop; fallback automático a JPEG en iOS Safari
    if (supportsWebPEncoding()) {
      return { mime: 'image/webp', ext: 'webp' };
    }
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  function isVideoFile(file) {
    if (!file) return false;
    const mime = (file.type || '').toLowerCase();
    const name = file.name || '';
    return mime.startsWith('video/') || /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(name);
  }

  function isImageFile(file) {
    if (!file) return false;
    const mime = (file.type || '').toLowerCase();
    const name = file.name || '';
    return mime.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(name);
  }

  function normalizeVideoMime(file) {
    const raw = ((file && file.type) || '').toLowerCase().split(';')[0].trim();
    if (raw === 'video/mp4' || raw === 'video/webm' || raw === 'video/quicktime') {
      return raw;
    }
    const name = ((file && file.name) || '').toLowerCase();
    if (name.endsWith('.webm')) return 'video/webm';
    if (name.endsWith('.mov')) return 'video/quicktime';
    return 'video/mp4';
  }

  function encodeImageViaCanvas(file, maxDim, quality, targetMime, targetExt, suffix = '') {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);

      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        const origW = img.naturalWidth || img.width || 1280;
        const origH = img.naturalHeight || img.height || 720;
        let w = origW;
        let h = origH;

        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }

        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo inicializar el lienzo para optimizar la imagen.'));
          return;
        }
        if (targetMime === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(img, 0, 0, w, h);

        c.toBlob((blob) => {
          if (!blob) {
            reject(new Error('No se pudo comprimir la imagen.'));
            return;
          }
          // Protección extra contra fallback silencioso de Safari a image/png
          if (targetMime === 'image/webp' && blob.type !== 'image/webp') {
            c.toBlob((jpgBlob) => {
              if (!jpgBlob) {
                reject(new Error('No se pudo codificar la imagen en JPEG.'));
                return;
              }
              const baseName = (file.name || 'foto_boda').replace(/\.[^/.]+$/, '');
              resolve(new File([jpgBlob], `${baseName}${suffix}.jpg`, { type: 'image/jpeg' }));
            }, 'image/jpeg', quality);
            return;
          }
          const finalMime = blob.type || targetMime;
          const finalExt = finalMime === 'image/webp' ? 'webp' : (finalMime === 'image/jpeg' ? 'jpg' : targetExt);
          const baseName = (file.name || 'foto_boda').replace(/\.[^/.]+$/, '');
          resolve(new File([blob], `${baseName}${suffix}.${finalExt}`, { type: finalMime }));
        }, targetMime, quality);
      };

      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('No se pudo leer la imagen seleccionada.'));
      };

      img.src = objUrl;
    });
  }

  async function compressImageVariant(file, maxDim, quality, maxSizeMB, suffix = '') {
    const fmt = getTargetImageFormat();
    const baseName = (file.name || 'foto_boda').replace(/\.[^/.]+$/, '');

    if (typeof window.imageCompression === 'function') {
      const baseOptions = {
        maxWidthOrHeight: maxDim,
        initialQuality: quality,
        maxSizeMB,
        fileType: fmt.mime,
        alwaysKeepResolution: false,
        maxIteration: 6,
        libURL: '/assets/js/vendor/browser-image-compression.js'
      };

      let compressed = null;
      try {
        compressed = await window.imageCompression(file, { ...baseOptions, useWebWorker: true });
      } catch (workerErr) {
        try {
          compressed = await window.imageCompression(file, { ...baseOptions, useWebWorker: false });
        } catch (mainErr) {
          compressed = null;
        }
      }

      if (compressed && compressed.size > 0) {
        const outMime = (compressed.type || '').toLowerCase();
        // Verificar que la librería convirtió al formato objetivo (y no devolvió PNG ni el archivo original sin convertir)
        if (outMime === fmt.mime) {
          return new File([compressed], `${baseName}${suffix}.${fmt.ext}`, { type: fmt.mime });
        }
        // Si devolvió un formato distinto (p.ej. archivo pequeño sin recomprimir), forzar conversión vía canvas
        return encodeImageViaCanvas(compressed, maxDim, quality, fmt.mime, fmt.ext, suffix);
      }
    }

    return encodeImageViaCanvas(file, maxDim, quality, fmt.mime, fmt.ext, suffix);
  }

  async function processImageForUpload(file) {
    // Genera 2 archivos en el navegador:
    // 1) Optimizado principal: máx. 1920px, calidad 0.8 (WebP o JPEG en iOS Safari)
    // 2) Thumbnail: máx. 400px, calidad 0.7 (WebP o JPEG en iOS Safari)
    const mainFile = await compressImageVariant(file, 1920, 0.8, 2.5, '');
    const thumbFile = await compressImageVariant(mainFile, 400, 0.7, 0.25, '_thumb');

    if (mainFile.size > MAX_IMAGE_SIZE) {
      throw new Error(`La foto optimizada supera el máximo de ${(MAX_IMAGE_SIZE / (1024 * 1024)).toFixed(0)} MB.`);
    }
    if (thumbFile.size > MAX_THUMB_SIZE) {
      throw new Error('No se pudo generar una miniatura ligera para la foto.');
    }

    return {
      mediaType: 'image',
      mainFile,
      mimeType: mainFile.type,
      thumbFile,
      thumbMimeType: thumbFile.type,
      duration: null,
      originalName: file.name || mainFile.name
    };
  }

  function extractVideoMetadataAndThumb(file) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      const objUrl = URL.createObjectURL(file);
      let settled = false;
      let timeoutId = null;

      const cleanup = () => {
        if (timeoutId) clearTimeout(timeoutId);
        video.onloadedmetadata = null;
        video.onloadeddata = null;
        video.onseeked = null;
        video.onerror = null;
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch (e) {}
        URL.revokeObjectURL(objUrl);
      };

      const fail = (message) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(message));
      };

      const finishWithFrame = (durationSec) => {
        if (settled) return;
        if (!Number.isFinite(durationSec) || durationSec <= 0) {
          fail('No se pudo leer la duración del video. Intenta con un clip en formato MP4 o MOV.');
          return;
        }
        if (durationSec > MAX_VIDEO_DURATION + 0.5) {
          fail(`El video dura ${Math.ceil(durationSec)} s y el máximo permitido es de ${MAX_VIDEO_DURATION} segundos.`);
          return;
        }

        const vw = video.videoWidth || 1280;
        const vh = video.videoHeight || 720;
        const maxDim = 720;
        let cw = vw;
        let ch = vh;
        if (cw > maxDim || ch > maxDim) {
          const ratio = Math.min(maxDim / cw, maxDim / ch);
          cw = Math.max(1, Math.round(cw * ratio));
          ch = Math.max(1, Math.round(ch * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          fail('No se pudo generar la portada del video.');
          return;
        }

        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, cw, ch);
        try {
          ctx.drawImage(video, 0, 0, cw, ch);
        } catch (drawErr) {
          fail('No se pudo capturar el primer fotograma del video.');
          return;
        }

        const fmt = getTargetImageFormat();
        const baseName = (file.name || 'video_boda').replace(/\.[^/.]+$/, '');

        const exportBlob = (mime, ext) => {
          canvas.toBlob((blob) => {
            if (settled) return;
            if (!blob) {
              fail('No se pudo convertir la portada del video.');
              return;
            }
            if (mime === 'image/webp' && blob.type !== 'image/webp') {
              exportBlob('image/jpeg', 'jpg');
              return;
            }
            settled = true;
            cleanup();
            const finalMime = blob.type || mime;
            const finalExt = finalMime === 'image/webp' ? 'webp' : 'jpg';
            const thumbFile = new File([blob], `${baseName}_thumb.${finalExt}`, { type: finalMime });
            resolve({ duration: Number(durationSec.toFixed(2)), thumbFile });
          }, mime, 0.82);
        };

        exportBlob(fmt.mime, fmt.ext);
      };

      const seekForFirstFrame = (durationSec) => {
        if (durationSec > MAX_VIDEO_DURATION + 0.5) {
          fail(`El video dura ${Math.ceil(durationSec)} s y el máximo permitido es de ${MAX_VIDEO_DURATION} segundos.`);
          return;
        }

        const targetTime = Math.min(0.1, durationSec > 0.2 ? 0.1 : 0);
        let frameCaptured = false;
        const captureOnce = () => {
          if (frameCaptured || settled) return;
          frameCaptured = true;
          finishWithFrame(durationSec);
        };

        video.onseeked = captureOnce;
        try {
          video.currentTime = targetTime;
        } catch (e) {
          captureOnce();
        }

        // Respaldo si el navegador ya tenía el fotograma en 0 y no dispara seeked
        setTimeout(() => {
          if (!frameCaptured && !settled && video.readyState >= 2) {
            captureOnce();
          }
        }, 700);
      };

      timeoutId = setTimeout(() => {
        fail('Tiempo agotado al analizar el video. Verifica que no esté dañado.');
      }, 25000);

      video.muted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.preload = 'auto';

      video.onloadedmetadata = () => {
        if (settled) return;
        const rawDur = video.duration;
        if (Number.isFinite(rawDur) && rawDur > 0) {
          seekForFirstFrame(rawDur);
          return;
        }

        // Workaround para clips WebM grabados con MediaRecorder en Chrome/Android (duration === Infinity)
        if (typeof file._recordedDuration === 'number' && file._recordedDuration > 0) {
          seekForFirstFrame(file._recordedDuration);
          return;
        }

        const onDurationResolve = () => {
          video.removeEventListener('timeupdate', onDurationResolve);
          const resolvedDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
          seekForFirstFrame(resolvedDur);
        };
        video.addEventListener('timeupdate', onDurationResolve);
        try {
          video.currentTime = 1e101;
        } catch (e) {
          fail('No se pudo determinar la duración del video.');
        }
      };

      video.onerror = () => {
        fail('Formato de video no compatible con tu navegador. Usa MP4, MOV o WEBM.');
      };

      video.src = objUrl;
      video.load();
    });
  }

  async function processVideoForUpload(file) {
    if (file.size > MAX_VIDEO_SIZE) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      throw new Error(`El video pesa ${mb} MB y el máximo permitido es de ${MAX_VIDEO_SIZE_MB} MB.`);
    }

    let duration;
    let thumbFile;
    try {
      const extracted = await extractVideoMetadataAndThumb(file);
      duration = extracted.duration;
      thumbFile = extracted.thumbFile;
    } catch (err) {
      if (file._recordedThumbBlob && typeof file._recordedDuration === 'number' && file._recordedDuration > 0) {
        duration = Math.min(file._recordedDuration, MAX_VIDEO_DURATION);
        thumbFile = file._recordedThumbBlob instanceof File
          ? file._recordedThumbBlob
          : new File([file._recordedThumbBlob], `thumb_${Date.now()}.jpg`, { type: file._recordedThumbBlob.type || 'image/jpeg' });
      } else {
        throw err;
      }
    }
    const mimeType = normalizeVideoMime(file);

    return {
      mediaType: 'video',
      mainFile: file,
      mimeType,
      thumbFile,
      thumbMimeType: thumbFile.type,
      duration,
      originalName: file.name || `boda_video_${Date.now()}.mp4`
    };
  }

  // =====================================================================
  // 8. CÁMARA EN VIVO MULTI-CAPTURA + RESPALDO NATIVO (MODO STANDBY)
  // =====================================================================
  function isSecureCameraContext() {
    if (typeof window.isSecureContext === 'boolean') {
      return window.isSecureContext;
    }
    const proto = window.location.protocol;
    const host = window.location.hostname;
    return proto === 'https:' || host === 'localhost' || host === '127.0.0.1';
  }

  function canUseLiveCamera() {
    return Boolean(
      (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') ||
      typeof navigator.getUserMedia === 'function' ||
      typeof navigator.webkitGetUserMedia === 'function' ||
      typeof navigator.mozGetUserMedia === 'function'
    );
  }

  function requestCameraMediaStream(constraints) {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      return navigator.mediaDevices.getUserMedia(constraints);
    }
    const legacyGetUserMedia =
      navigator.getUserMedia ||
      navigator.webkitGetUserMedia ||
      navigator.mozGetUserMedia;
    if (typeof legacyGetUserMedia === 'function') {
      return new Promise((resolve, reject) => {
        legacyGetUserMedia.call(navigator, constraints, resolve, reject);
      });
    }
    return Promise.reject(new Error('getUserMedia no disponible'));
  }

  function formatDurationMMSS(totalSec) {
    const s = Math.max(0, Math.round(totalSec || 0));
    const mins = String(Math.floor(s / 60)).padStart(2, '0');
    const secs = String(s % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function openNativeCamera(mode = 'photo') {
    if (isUploadClosed()) {
      showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
      applyUploadClosedUI();
      return false;
    }
    const targetInput = mode === 'video' ? inputNativeVideoCamera : inputNativePhotoCamera;
    if (!targetInput) return false;
    targetInput.value = '';
    targetInput.click();
    return true;
  }

  function getActiveVideoTrack() {
    if (!cameraStream) return null;
    const tracks = cameraStream.getVideoTracks();
    return tracks && tracks.length > 0 ? tracks[0] : null;
  }

  function resetHardwareCameraControlsUI() {
    cameraTorchEnabled = false;
    cameraZoomCapabilities = null;
    currentCameraZoom = 1;
    if (btnCameraTorch) {
      btnCameraTorch.style.display = 'none';
      btnCameraTorch.classList.remove('is-active');
      btnCameraTorch.setAttribute('aria-pressed', 'false');
    }
    if (liveCamZoomBar) {
      liveCamZoomBar.style.display = 'none';
      liveCamZoomBar.innerHTML = '';
    }
  }

  function updateZoomButtonsUI(zoomVal) {
    if (!liveCamZoomBar) return;
    const btns = liveCamZoomBar.querySelectorAll('.live-cam-zoom-btn');
    let closestBtn = null;
    let closestDiff = Infinity;
    btns.forEach((btn) => {
      const v = Number(btn.dataset.zoom || 1);
      const diff = Math.abs(v - zoomVal);
      if (diff < closestDiff) {
        closestDiff = diff;
        closestBtn = btn;
      }
      btn.classList.remove('is-active');
    });
    if (closestBtn) closestBtn.classList.add('is-active');
  }

  async function applyCameraZoom(targetZoom) {
    const track = getActiveVideoTrack();
    if (!track || !cameraZoomCapabilities) return;
    const { min, max } = cameraZoomCapabilities;
    const clamped = Math.max(min, Math.min(max, Number(targetZoom) || min));
    try {
      await track.applyConstraints({ advanced: [{ zoom: clamped }] });
      currentCameraZoom = clamped;
      updateZoomButtonsUI(clamped);
    } catch (e) {}
  }

  function syncHardwareCameraControls() {
    resetHardwareCameraControlsUI();
    const track = getActiveVideoTrack();
    if (!track || typeof track.getCapabilities !== 'function') return;

    let caps = null;
    try {
      caps = track.getCapabilities();
    } catch (e) {
      return;
    }
    if (!caps) return;

    if (caps.torch && btnCameraTorch) {
      btnCameraTorch.style.display = 'grid';
      btnCameraTorch.classList.remove('is-active');
      btnCameraTorch.setAttribute('aria-pressed', 'false');
    }

    if (caps.zoom && Number.isFinite(caps.zoom.min) && Number.isFinite(caps.zoom.max) && caps.zoom.max > caps.zoom.min + 0.25 && liveCamZoomBar) {
      const minZ = caps.zoom.min;
      const maxZ = caps.zoom.max;
      cameraZoomCapabilities = { min: minZ, max: maxZ, step: caps.zoom.step || 0.1 };
      const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
      currentCameraZoom = Number.isFinite(settings.zoom) ? settings.zoom : Math.max(minZ, Math.min(maxZ, 1));

      const presets = [];
      if (minZ <= 0.65) presets.push(Number(minZ.toFixed(1)));
      if (minZ <= 1 && maxZ >= 1) presets.push(1);
      else presets.push(Number(minZ.toFixed(1)));
      if (maxZ >= 2) presets.push(2);
      if (maxZ >= 3.5) presets.push(3);
      else if (maxZ > 1.4 && presets.length < 2) presets.push(Number(maxZ.toFixed(1)));

      const uniquePresets = Array.from(new Set(presets)).sort((a, b) => a - b);
      if (uniquePresets.length >= 2) {
        liveCamZoomBar.innerHTML = '';
        uniquePresets.forEach((z) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'live-cam-zoom-btn';
          btn.dataset.zoom = String(z);
          btn.textContent = `${Number.isInteger(z) ? z : z.toFixed(1)}×`;
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            applyCameraZoom(z);
          });
          liveCamZoomBar.appendChild(btn);
        });
        liveCamZoomBar.style.display = 'inline-flex';
        updateZoomButtonsUI(currentCameraZoom);
      }
    }
  }

  async function toggleCameraTorch() {
    const track = getActiveVideoTrack();
    if (!track || !btnCameraTorch) return;
    const nextState = !cameraTorchEnabled;
    try {
      await track.applyConstraints({ advanced: [{ torch: nextState }] });
      cameraTorchEnabled = nextState;
      btnCameraTorch.classList.toggle('is-active', cameraTorchEnabled);
      btnCameraTorch.setAttribute('aria-pressed', cameraTorchEnabled ? 'true' : 'false');
    } catch (e) {
      showToast('El flash no está disponible en esta lente.', 'info', 'Flash');
    }
  }

  function showFocusRingAt(clientX, clientY) {
    if (!liveCamViewport || !cameraFocusRing) return;
    const rect = liveCamViewport.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    cameraFocusRing.style.left = `${x}px`;
    cameraFocusRing.style.top = `${y}px`;
    cameraFocusRing.classList.add('is-visible');
    clearTimeout(cameraFocusTimer);
    cameraFocusTimer = setTimeout(() => {
      if (cameraFocusRing) cameraFocusRing.classList.remove('is-visible');
    }, 650);

    const track = getActiveVideoTrack();
    if (track && typeof track.applyConstraints === 'function' && rect.width > 0 && rect.height > 0) {
      const nx = Math.max(0, Math.min(1, x / rect.width));
      const ny = Math.max(0, Math.min(1, y / rect.height));
      try {
        track.applyConstraints({
          advanced: [{ pointsOfInterest: [{ x: nx, y: ny }], focusMode: 'single-shot' }]
        }).then(() => {
          // Restaurar enfoque continuo tras enfocar para que el video no quede borroso al moverse
          setTimeout(() => {
            const liveTrack = getActiveVideoTrack();
            if (!liveTrack || liveTrack !== track || typeof liveTrack.getCapabilities !== 'function') return;
            try {
              const caps = liveTrack.getCapabilities();
              if (caps && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
                liveTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
              }
            } catch (e) {}
          }, 2500);
        }).catch(() => {});
      } catch (e) {}
    }
  }

  async function optimizeVideoTrackForQuality(track, isVideo) {
    if (!track || typeof track.applyConstraints !== 'function') return;
    let caps = null;
    let settings = {};
    try {
      if (typeof track.getCapabilities === 'function') caps = track.getCapabilities();
      if (typeof track.getSettings === 'function') settings = track.getSettings() || {};
    } catch (e) {}

    if (isVideo) {
      const curW = Number(settings.width) || 0;
      const curH = Number(settings.height) || 0;
      const curLong = Math.max(curW, curH);
      const curShort = Math.min(curW, curH);
      if (curLong < 1800 || curShort < 1000) {
        const isPortraitTrack = curH > curW;
        const maxCapW = caps && caps.width && Number.isFinite(caps.width.max) ? caps.width.max : 1920;
        const maxCapH = caps && caps.height && Number.isFinite(caps.height.max) ? caps.height.max : 1080;
        const targetW = isPortraitTrack ? Math.min(1080, maxCapW) : Math.min(1920, maxCapW);
        const targetH = isPortraitTrack ? Math.min(1920, maxCapH) : Math.min(1080, maxCapH);
        const boost = {
          width: { ideal: targetW },
          height: { ideal: targetH },
          frameRate: { ideal: 30, max: 30 }
        };
        if (caps && Array.isArray(caps.resizeMode) && caps.resizeMode.includes('none')) {
          boost.resizeMode = 'none';
        }
        try {
          await track.applyConstraints(boost);
        } catch (e) {}
      }
    }

    if (caps) {
      const advanced = {};
      if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        advanced.focusMode = 'continuous';
      }
      if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) {
        advanced.exposureMode = 'continuous';
      }
      if (Array.isArray(caps.whiteBalanceMode) && caps.whiteBalanceMode.includes('continuous')) {
        advanced.whiteBalanceMode = 'continuous';
      }
      if (Object.keys(advanced).length > 0) {
        try {
          await track.applyConstraints({ advanced: [advanced] });
        } catch (e) {}
      }
    }
  }

  function updateLiveCameraQualityLabel() {
    if (!liveCamModeText) return;
    if (currentCameraMode !== 'video') {
      liveCamModeText.textContent = 'Cámara de Fotos';
      return;
    }
    const track = getActiveVideoTrack();
    const settings = track && typeof track.getSettings === 'function' ? (track.getSettings() || {}) : {};
    const w = Number(settings.width) || (cameraVideo ? cameraVideo.videoWidth : 0) || 0;
    const h = Number(settings.height) || (cameraVideo ? cameraVideo.videoHeight : 0) || 0;
    const shortSide = Math.min(w, h);
    const longSide = Math.max(w, h);
    if (shortSide >= 1000 || longSide >= 1800) {
      liveCamModeText.textContent = 'Video · 1080p HD';
    } else if (shortSide >= 680 || longSide >= 1200) {
      liveCamModeText.textContent = 'Video · 720p HD';
    } else {
      liveCamModeText.textContent = 'Cámara de Video';
    }
  }

  function stopCameraStream() {
    cameraRequestId++;
    stopRecording(false);
    const activeTrack = getActiveVideoTrack();
    if (activeTrack && cameraTorchEnabled) {
      try { activeTrack.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {}); } catch (e) {}
    }
    resetHardwareCameraControlsUI();
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => {
        try { track.stop(); } catch (e) {}
      });
      cameraStream = null;
    }
    if (cameraVideo) {
      cameraVideo.srcObject = null;
      cameraVideo.classList.remove('is-mirrored');
    }
  }

  function showCameraPermissionMessage(title, message, options = {}) {
    const liveSupported = options.liveSupported !== undefined ? options.liveSupported : canUseLiveCamera();
    if (cameraPermTitle) cameraPermTitle.textContent = title;
    if (cameraPermMessage) cameraPermMessage.textContent = message;
    if (btnRetryCameraPermission) {
      btnRetryCameraPermission.disabled = false;
      btnRetryCameraPermission.textContent = liveSupported
        ? 'Permitir y Abrir Cámara'
        : 'Abrir Cámara del Teléfono';
    }
    if (btnNativeCameraFallback) {
      btnNativeCameraFallback.style.display = liveSupported ? 'inline-flex' : 'none';
      btnNativeCameraFallback.textContent = currentCameraMode === 'video'
        ? 'Abrir Cámara de Video del Teléfono'
        : 'Abrir Cámara del Teléfono';
    }
    if (cameraPermissionOverlay) cameraPermissionOverlay.style.display = 'flex';
  }

  function hideCameraPermissionMessage() {
    if (cameraPermissionOverlay) cameraPermissionOverlay.style.display = 'none';
  }

  async function startLiveCameraStream(facingMode = 'environment') {
    stopCameraStream();
    const reqId = ++cameraRequestId;
    currentFacingMode = facingMode;
    hideCameraPermissionMessage();

    if (!canUseLiveCamera()) {
      const needsHttpsHint = !isSecureCameraContext()
        ? 'Para tomar varias fotos y videos seguidos sin salir de la cámara, el sitio debe abrirse con HTTPS. Por ahora puedes usar la cámara del teléfono.'
        : 'Este navegador no soporta la cámara continua en vivo, pero puedes usar la cámara de tu teléfono con el botón de abajo.';
      showCameraPermissionMessage(
        'Usa la cámara de tu teléfono',
        needsHttpsHint,
        { liveSupported: false }
      );
      return false;
    }

    const isVideo = currentCameraMode === 'video';
    const isPortraitViewport = window.innerHeight > window.innerWidth;
    const hqAudioConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: true,
      sampleRate: { ideal: 48000 }
    };
    const portraitFullHdVideo = {
      facingMode: { ideal: facingMode },
      width: { min: 720, ideal: 1080 },
      height: { min: 1280, ideal: 1920 },
      frameRate: { ideal: 30, max: 30 }
    };
    const landscapeFullHdVideo = {
      facingMode: { ideal: facingMode },
      width: { min: 1280, ideal: 1920 },
      height: { min: 720, ideal: 1080 },
      frameRate: { ideal: 30, max: 30 }
    };

    const constraintAttempts = isVideo
      ? [
          {
            video: isPortraitViewport ? portraitFullHdVideo : landscapeFullHdVideo,
            audio: hqAudioConstraints
          },
          {
            video: isPortraitViewport ? landscapeFullHdVideo : portraitFullHdVideo,
            audio: hqAudioConstraints
          },
          {
            video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
            audio: true
          },
          {
            video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
            audio: true
          },
          { video: { facingMode: { ideal: facingMode } }, audio: true },
          {
            video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
            audio: false
          },
          { video: true, audio: false }
        ]
      : [
          {
            video: { facingMode: { ideal: facingMode }, width: { ideal: 2560 }, height: { ideal: 1920 } },
            audio: false
          },
          {
            video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false
          },
          { video: { facingMode: { ideal: facingMode } }, audio: false },
          { video: true, audio: false }
        ];

    let stream = null;
    let lastError = null;
    let openedVideoWithoutAudio = false;

    for (let i = 0; i < constraintAttempts.length; i++) {
      const attempt = constraintAttempts[i];
      try {
        stream = await requestCameraMediaStream(attempt);
        if (isVideo && attempt.audio === false) {
          openedVideoWithoutAudio = true;
        }
        break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!stream) {
      if (reqId !== cameraRequestId || !liveCameraModal || !liveCameraModal.classList.contains('is-open')) {
        return false;
      }
      const errName = lastError && lastError.name ? lastError.name : '';
      const isDenied = errName === 'NotAllowedError' || errName === 'PermissionDeniedError';
      const isNotFound = errName === 'NotFoundError' || errName === 'DevicesNotFoundError';
      if (isDenied) {
        showCameraPermissionMessage(
          'Permiso de cámara bloqueado',
          'Tu navegador bloqueó el acceso a la cámara. Habilita el permiso en la barra de dirección para tomar varias fotos seguidas, o usa la cámara de tu teléfono.',
          { liveSupported: true }
        );
      } else if (isNotFound) {
        showCameraPermissionMessage(
          'No se detectó cámara en vivo',
          'No se encontró una cámara disponible desde el navegador. Puedes abrir la cámara de tu teléfono con el botón de abajo.',
          { liveSupported: true }
        );
      } else {
        showCameraPermissionMessage(
          'No se pudo iniciar la cámara en vivo',
          'Verifica que ninguna otra app esté usando la cámara, vuelve a intentarlo o abre directamente la cámara de tu teléfono.',
          { liveSupported: true }
        );
      }
      return false;
    }

    // Si el usuario cerró el modal o lanzó otra solicitud mientras esperaba permiso, liberar el stream
    if (reqId !== cameraRequestId || !liveCameraModal || !liveCameraModal.classList.contains('is-open')) {
      stream.getTracks().forEach((track) => {
        try { track.stop(); } catch (e) {}
      });
      return false;
    }

    cameraStream = stream;

    const primaryVideoTrack = getActiveVideoTrack();
    await optimizeVideoTrackForQuality(primaryVideoTrack, isVideo);

    if (cameraVideo && cameraStream) {
      cameraVideo.setAttribute('playsinline', '');
      cameraVideo.setAttribute('webkit-playsinline', '');
      cameraVideo.muted = true;
      cameraVideo.srcObject = cameraStream;
      cameraVideo.classList.toggle('is-mirrored', facingMode === 'user');
      cameraVideo.onloadedmetadata = () => {
        updateLiveCameraQualityLabel();
      };
      try {
        await cameraVideo.play();
      } catch (e) {}
    }

    syncHardwareCameraControls();
    updateLiveCameraQualityLabel();

    if (openedVideoWithoutAudio) {
      showToast('Micrófono no disponible: podrás grabar clips continuos sin audio.', 'info', 'Video sin audio');
    }

    return true;
  }

  function renderCaptureTray() {
    if (!cameraCaptureTray || !cameraCaptureTrayWrap) return;
    cameraCaptureTray.innerHTML = '';

    const count = capturedQueue.length;
    cameraCaptureTrayWrap.style.display = count > 0 ? 'block' : 'none';

    if (btnUploadCapturedBatch) {
      btnUploadCapturedBatch.style.display = count > 0 ? 'inline-flex' : 'none';
    }
    if (uploadBatchCount) {
      uploadBatchCount.textContent = String(count);
    }

    if (liveCamHint) {
      if (count > 0) {
        liveCamHint.textContent = `${count} ${count === 1 ? 'captura' : 'capturas'} · Sigue o pulsa Listo`;
      } else {
        liveCamHint.textContent = currentCameraMode === 'video'
          ? `Graba varios clips (máx. ${MAX_VIDEO_DURATION}s)`
          : 'Toma todas las fotos que quieras';
      }
    }

    updateQuotaUI();

    capturedQueue.forEach((entry) => {
      const thumb = document.createElement('div');
      thumb.className = 'cam-tray-thumb';

      if (entry.type === 'video') {
        thumb.innerHTML = `
          <video src="${entry.previewUrl}" muted playsinline preload="metadata"></video>
          <span class="cam-tray-vid-tag">VID</span>
          <button type="button" class="cam-tray-remove" aria-label="Quitar"><svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
        `;
      } else {
        thumb.innerHTML = `
          <img src="${entry.previewUrl}" alt="Captura" />
          <button type="button" class="cam-tray-remove" aria-label="Quitar"><svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
        `;
      }

      thumb.addEventListener('click', (e) => {
        if (e.target.closest('.cam-tray-remove')) {
          e.stopPropagation();
          removeCapturedItem(entry.id);
          return;
        }
        openCapturedItemPreview(entry.id);
      });

      cameraCaptureTray.appendChild(thumb);
    });

    if (count > 0 && cameraCaptureTrayWrap) {
      cameraCaptureTrayWrap.scrollLeft = cameraCaptureTrayWrap.scrollWidth;
    }
  }

  function removeCapturedItem(id) {
    const idx = capturedQueue.findIndex((x) => x.id === id);
    if (idx !== -1) {
      const entry = capturedQueue[idx];
      try { URL.revokeObjectURL(entry.previewUrl); } catch (e) {}
      capturedQueue.splice(idx, 1);
      if (entry.draftId) {
        sessionCaptureIds = sessionCaptureIds.filter((sid) => sid !== entry.draftId);
        deleteStandbyItem(entry.draftId, { skipConfirm: true, silent: true });
      }
    }
    if (previewingQueueId === id) closeCapturedItemPreview();
    renderCaptureTray();
  }

  function clearCapturedQueue() {
    capturedQueue.forEach((entry) => {
      try { URL.revokeObjectURL(entry.previewUrl); } catch (e) {}
    });
    capturedQueue = [];
    closeCapturedItemPreview();
    renderCaptureTray();
  }

  function getSessionReviewItems() {
    return sessionCaptureIds
      .map((id) => standbyItems.find((x) => x.id === id))
      .filter(Boolean);
  }

  function getSelectedSessionItems() {
    return getSessionReviewItems().filter((x) => x.selected);
  }

  function getSelectedSessionVideoCount() {
    return getSessionReviewItems().filter((x) => x.selected && x.type === 'video').length;
  }

  function rebuildCapturedQueueFromSession() {
    clearCapturedQueue();
    const items = getSessionReviewItems();
    items.forEach((draft) => {
      const previewSource = draft.previewBlob || draft.file;
      capturedQueue.push({
        id: `q_${draft.id}`,
        draftId: draft.id,
        file: draft.file,
        type: draft.type,
        previewUrl: previewSource ? URL.createObjectURL(previewSource) : ''
      });
    });
    renderCaptureTray();
  }

  function openCapturedItemPreview(id) {
    const entry = capturedQueue.find((x) => x.id === id);
    if (!entry || !cameraItemPreview) return;
    previewingQueueId = id;

    if (entry.type === 'video') {
      if (cameraItemPreviewImg) cameraItemPreviewImg.style.display = 'none';
      if (cameraItemPreviewVideo) {
        cameraItemPreviewVideo.src = entry.previewUrl;
        cameraItemPreviewVideo.style.display = 'block';
        cameraItemPreviewVideo.play().catch(() => {});
      }
    } else {
      if (cameraItemPreviewVideo) {
        cameraItemPreviewVideo.pause();
        cameraItemPreviewVideo.style.display = 'none';
      }
      if (cameraItemPreviewImg) {
        cameraItemPreviewImg.src = entry.previewUrl;
        cameraItemPreviewImg.style.display = 'block';
      }
    }
    cameraItemPreview.style.display = 'flex';
  }

  function closeCapturedItemPreview() {
    previewingQueueId = null;
    if (cameraItemPreview) cameraItemPreview.style.display = 'none';
    if (cameraItemPreviewVideo) {
      cameraItemPreviewVideo.pause();
      cameraItemPreviewVideo.src = '';
    }
  }

  function updateLiveCameraModeUI() {
    const isVideo = currentCameraMode === 'video';
    updateLiveCameraQualityLabel();
    if (cameraRecLimitLabel) {
      cameraRecLimitLabel.textContent = `/ ${formatDurationMMSS(MAX_VIDEO_DURATION)}`;
    }
    if (btnCameraShutter) btnCameraShutter.style.display = isVideo ? 'none' : 'grid';
    if (btnCameraRecord) btnCameraRecord.style.display = isVideo ? 'grid' : 'none';
    if (btnCamModePhoto) {
      btnCamModePhoto.classList.toggle('is-active', !isVideo);
      btnCamModePhoto.setAttribute('aria-selected', !isVideo ? 'true' : 'false');
    }
    if (btnCamModeVideo) {
      btnCamModeVideo.classList.toggle('is-active', isVideo);
      btnCamModeVideo.setAttribute('aria-selected', isVideo ? 'true' : 'false');
    }
    renderCaptureTray();
  }

  async function switchLiveCameraMode(nextMode) {
    const targetMode = nextMode === 'video' ? 'video' : 'photo';
    if (targetMode === currentCameraMode) return;
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      showToast('Detén la grabación actual antes de cambiar de modo.', 'info', 'Grabando');
      return;
    }
    if (targetMode === 'video' && typeof MediaRecorder === 'undefined') {
      showToast('Tu navegador no permite grabar video en vivo desde aquí.', 'warning', 'Video no compatible');
      return;
    }

    currentCameraMode = targetMode;
    sessionCaptureMode = targetMode;
    updateLiveCameraModeUI();

    // Si cambiamos a video y el stream actual no tiene pista de audio, reiniciar stream para incluir micrófono
    if (targetMode === 'video') {
      const hasAudioTrack = Boolean(cameraStream && cameraStream.getAudioTracks().length > 0);
      if (!hasAudioTrack) {
        await startLiveCameraStream(currentFacingMode);
      }
    }
  }

  async function openLiveCamera(mode, options = {}) {
    if (!liveCameraModal) return;
    if (isUploadClosed()) {
      showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
      applyUploadClosedUI();
      return;
    }

    currentCameraMode = mode === 'video' ? 'video' : 'photo';
    sessionCaptureMode = currentCameraMode;
    sessionUsedNativeCamera = false;
    pendingFinishAfterRecord = false;

    if (options.preserveSession) {
      rebuildCapturedQueueFromSession();
    } else {
      sessionCaptureIds = [];
      clearCapturedQueue();
    }

    updateLiveCameraModeUI();

    liveCameraModal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    updateLandscapeAllowance();

    // Solicita el permiso y abre la cámara inmediatamente tras el clic del usuario
    await startLiveCameraStream(currentFacingMode);
  }

  function closeLiveCamera(options = {}) {
    pendingFinishAfterRecord = false;
    stopCameraStream();
    hideCameraPermissionMessage();
    clearCapturedQueue();
    if (!options.preserveSession) {
      sessionCaptureIds = [];
    }
    if (liveCameraModal) liveCameraModal.classList.remove('is-open');
    if (!options.keepBodyLocked) {
      document.body.style.overflow = '';
    }
    updateLandscapeAllowance();
  }

  function reconcileSessionSelectionWithQuota() {
    // Sin límite de fotos ni videos por invitado.
  }

  async function finishCameraSessionToReview() {
    if (pendingCaptureSaves.size > 0) {
      await Promise.allSettled(Array.from(pendingCaptureSaves));
    }
    const items = getSessionReviewItems();
    if (items.length === 0) {
      closeLiveCamera();
      return;
    }
    closeLiveCamera({ preserveSession: true, keepBodyLocked: true });
    openCaptureReview();
  }

  function openCaptureReview() {
    if (!captureReviewModal) return;
    reconcileSessionSelectionWithQuota();
    captureReviewModal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    renderCaptureReview();
  }

  function closeCaptureReview(options = {}) {
    if (!captureReviewModal) return;
    const remainingItems = getSessionReviewItems();
    const remainingCount = remainingItems.length;

    captureReviewModal.classList.remove('is-open');
    if (!options.keepBodyLocked) {
      document.body.style.overflow = '';
    }

    if (options.clearSession !== false) {
      sessionCaptureIds = [];
    }

    updateQuotaUI();
    renderStandbyGrid();

    if (!options.silent && remainingCount > 0) {
      showToast(
        remainingCount === 1
          ? 'Tu captura quedó guardada en Galería Temporal para cuando quieras publicarla.'
          : `Tus ${remainingCount} capturas quedaron guardadas en Galería Temporal para cuando quieras publicarlas.`,
        'info',
        'Guardado en temporales'
      );
    }
  }

  function toggleSessionItemSelection(id) {
    const item = standbyItems.find((x) => x.id === id);
    if (!item || isPublishingStandby) return false;

    item.selected = !item.selected;
    persistStandbyItem(item).catch(() => {});
    updateQuotaUI();
    renderStandbyGrid();
    renderCaptureReview();
    return true;
  }

  function selectAllSessionItems() {
    if (isPublishingStandby) return;
    const items = getSessionReviewItems();

    items.forEach((item) => {
      if (item.selected) return;
      item.selected = true;
      persistStandbyItem(item).catch(() => {});
    });

    updateQuotaUI();
    renderStandbyGrid();
    renderCaptureReview();
  }

  function deselectAllSessionItems() {
    if (isPublishingStandby) return;
    getSessionReviewItems().forEach((item) => {
      if (item.selected) {
        item.selected = false;
        persistStandbyItem(item).catch(() => {});
      }
    });
    updateQuotaUI();
    renderStandbyGrid();
    renderCaptureReview();
  }

  function renderCaptureReview() {
    if (!captureReviewModal || !captureReviewGrid) return;
    const items = getSessionReviewItems();
    const selectedItems = items.filter((x) => x.selected);
    const selectedCount = selectedItems.length;
    const photoCount = items.filter((x) => x.type !== 'video').length;
    const videoCount = items.filter((x) => x.type === 'video').length;
    const hasMixed = photoCount > 0 && videoCount > 0;
    const isVideoOnly = videoCount > 0 && photoCount === 0;

    if (captureReviewTitle) {
      captureReviewTitle.textContent = hasMixed
        ? 'Elige qué recuerdos publicar'
        : (isVideoOnly ? 'Elige qué videos publicar' : 'Elige qué fotos publicar');
    }
    if (captureReviewSubtitle) {
      captureReviewSubtitle.textContent = `${selectedCount} ${selectedCount === 1 ? 'seleccionado' : 'seleccionados'} · Sin límite de publicación`;
    }
    if (captureReviewCountText) {
      if (hasMixed) {
        captureReviewCountText.textContent = `${photoCount} ${photoCount === 1 ? 'foto' : 'fotos'} · ${videoCount} ${videoCount === 1 ? 'video' : 'videos'} en caché`;
      } else {
        const noun = isVideoOnly ? (items.length === 1 ? 'video' : 'videos') : (items.length === 1 ? 'foto' : 'fotos');
        captureReviewCountText.textContent = `${items.length} ${noun} en caché`;
      }
    }
    if (btnReviewCaptureMoreLabel) {
      btnReviewCaptureMoreLabel.textContent = hasMixed
        ? 'Seguir capturando'
        : (sessionCaptureMode === 'video' ? 'Grabar más videos' : 'Tomar más fotos');
    }
    if (btnReviewPublishNow) {
      btnReviewPublishNow.disabled = isPublishingStandby || selectedCount === 0 || isUploadClosed();
    }
    if (btnReviewPublishLabel) {
      btnReviewPublishLabel.textContent = selectedCount > 0
        ? `Publicar ahora (${selectedCount})`
        : 'Selecciona al menos uno para publicar';
    }

    captureReviewGrid.innerHTML = '';

    if (items.length === 0) {
      if (captureReviewToolbar) captureReviewToolbar.style.display = 'none';
      if (captureReviewEmpty) captureReviewEmpty.style.display = 'flex';
      return;
    }

    if (captureReviewToolbar) captureReviewToolbar.style.display = 'flex';
    if (captureReviewEmpty) captureReviewEmpty.style.display = 'none';

    items.forEach((item, index) => {
      const tile = document.createElement('div');
      const isSelected = Boolean(item.selected);
      const isVideo = item.type === 'video';
      const durLabel = isVideo && item.duration ? ` · ${Math.round(item.duration)}s` : '';

      tile.className = `standby-tile${isSelected ? ' is-selected' : ''}`;
      tile.setAttribute('role', 'button');
      tile.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

      tile.innerHTML = `
        ${item.thumbUrl
          ? `<img src="${escapeHtml(item.thumbUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" decoding="async" />`
          : `<video muted playsinline preload="metadata"></video>`
        }
        <span class="standby-select-badge" aria-hidden="true">${isSelected ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>' : ''}</span>
        <button type="button" class="standby-delete-btn" title="Eliminar del caché" aria-label="Eliminar del caché">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        </button>
        ${isVideo ? `<span class="standby-vid-pill">VID${escapeHtml(durLabel)}</span>` : ''}
        <button type="button" class="standby-preview-btn" title="Ver en pantalla completa" aria-label="Ver en pantalla completa">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
        </button>
      `;

      if (!item.thumbUrl && isVideo) {
        const vEl = tile.querySelector('video');
        if (vEl) {
          if (!item.fullUrl) item.fullUrl = URL.createObjectURL(item.file);
          vEl.src = item.fullUrl;
        }
      }

      tile.addEventListener('click', (e) => {
        if (e.target.closest('.standby-delete-btn')) {
          e.stopPropagation();
          deleteStandbyItem(item.id, { skipConfirm: true, silent: true });
          showToast('Eliminada del caché.', 'info', 'Eliminada');
          return;
        }
        if (e.target.closest('.standby-preview-btn')) {
          e.stopPropagation();
          openLightboxAtIndex(index, items, 'standby');
          return;
        }
        toggleSessionItemSelection(item.id);
      });

      captureReviewGrid.appendChild(tile);
    });
  }

  function snapLivePhoto() {
    if (!cameraVideo || !cameraCanvas || !cameraStream) return;
    if (isUploadClosed()) {
      closeLiveCamera();
      showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
      return;
    }
    if (cameraVideo.readyState < 2 || !cameraVideo.videoWidth) {
      showToast('Espera un instante a que cargue la imagen de la cámara.', 'info', 'Iniciando cámara');
      return;
    }

    if (cameraFlash) {
      cameraFlash.classList.add('flash-active');
      setTimeout(() => cameraFlash.classList.remove('flash-active'), 140);
    }
    if (navigator.vibrate) {
      try { navigator.vibrate(14); } catch (e) {}
    }

    const vw = cameraVideo.videoWidth || 1280;
    const vh = cameraVideo.videoHeight || 720;
    const maxDim = 1920;
    let cw = vw;
    let ch = vh;
    if (cw > maxDim || ch > maxDim) {
      const r = Math.min(maxDim / cw, maxDim / ch);
      cw = Math.round(cw * r);
      ch = Math.round(ch * r);
    }

    cameraCanvas.width = cw;
    cameraCanvas.height = ch;
    const ctx = cameraCanvas.getContext('2d');
    ctx.save();
    if (currentFacingMode === 'user') {
      ctx.translate(cw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(cameraVideo, 0, 0, cw, ch);
    ctx.restore();

    cameraCanvas.toBlob((blob) => {
      if (!blob) return;
      const rawFile = new File([blob], `boda_foto_${Date.now()}.jpg`, { type: 'image/jpeg' });
      const queueEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        draftId: null,
        file: rawFile,
        type: 'image',
        previewUrl: URL.createObjectURL(rawFile)
      };
      // Mostrar inmediatamente en el carrete para ráfaga continua sin pausas ni Retake
      capturedQueue.push(queueEntry);
      renderCaptureTray();

      const savePromise = addFilesToStandby([rawFile], { silent: true })
        .then(({ addedItems }) => {
          const savedDraft = addedItems[0] || null;
          if (!savedDraft) return;
          // Si el usuario quitó la miniatura antes de terminar el guardado, borrarla de inmediato
          if (!capturedQueue.some((x) => x.id === queueEntry.id)) {
            deleteStandbyItem(savedDraft.id, { skipConfirm: true, silent: true });
            return;
          }
          queueEntry.draftId = savedDraft.id;
          if (!sessionCaptureIds.includes(savedDraft.id)) {
            sessionCaptureIds.push(savedDraft.id);
          }
        })
        .catch(() => {})
        .finally(() => {
          pendingCaptureSaves.delete(savePromise);
        });
      pendingCaptureSaves.add(savePromise);
    }, 'image/jpeg', 0.92);
  }

  function captureCurrentVideoPosterBlob() {
    return new Promise((resolve) => {
      if (!cameraVideo || !cameraCanvas || cameraVideo.readyState < 2 || !cameraVideo.videoWidth) {
        resolve(null);
        return;
      }
      const vw = cameraVideo.videoWidth || 1280;
      const vh = cameraVideo.videoHeight || 720;
      const maxDim = 720;
      const r = Math.min(1, maxDim / Math.max(vw, vh));
      const cw = Math.max(1, Math.round(vw * r));
      const ch = Math.max(1, Math.round(vh * r));
      cameraCanvas.width = cw;
      cameraCanvas.height = ch;
      const ctx = cameraCanvas.getContext('2d');
      ctx.save();
      if (currentFacingMode === 'user') {
        ctx.translate(cw, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(cameraVideo, 0, 0, cw, ch);
      ctx.restore();
      cameraCanvas.toBlob((blob) => resolve(blob || null), 'image/jpeg', 0.85);
    });
  }

  function startLiveRecording() {
    if (!cameraStream) return;
    if (isUploadClosed()) {
      closeLiveCamera();
      showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
      return;
    }

    recordedChunks = [];
    recordedApproxBytes = 0;
    recordedPosterBlob = null;
    captureCurrentVideoPosterBlob().then((b) => { recordedPosterBlob = b; }).catch(() => {});

    // Priorizar codecs hardware (H.264 High/Main MP4, H.264/VP9 WebM) antes que VP8 para evitar pixelación
    const preferredMimes = [
      'video/mp4;codecs=avc1.640028,mp4a.40.2',
      'video/mp4;codecs=avc1.4d4028,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=h264,opus',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    let chosenMime = '';
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
      chosenMime = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    }

    const activeTrack = getActiveVideoTrack();
    const trackSettings = activeTrack && typeof activeTrack.getSettings === 'function' ? (activeTrack.getSettings() || {}) : {};
    const trackW = Number(trackSettings.width) || (cameraVideo ? cameraVideo.videoWidth : 0) || 1280;
    const trackH = Number(trackSettings.height) || (cameraVideo ? cameraVideo.videoHeight : 0) || 720;
    const shortSide = Math.min(trackW, trackH);
    const longSide = Math.max(trackW, trackH);
    let targetVideoBitrate = 5500000; // 5.5 Mbps mínimo
    if (shortSide >= 1000 || longSide >= 1800) {
      targetVideoBitrate = 12000000; // 12 Mbps Full HD 1080p (nítido sin artefactos)
    } else if (shortSide >= 680 || longSide >= 1200) {
      targetVideoBitrate = 8000000; // 8 Mbps HD 720p
    }

    try {
      const options = {
        videoBitsPerSecond: targetVideoBitrate,
        audioBitsPerSecond: 128000
      };
      if (chosenMime) options.mimeType = chosenMime;

      try {
        mediaRecorder = new MediaRecorder(cameraStream, options);
      } catch (mrErr1) {
        try {
          mediaRecorder = new MediaRecorder(cameraStream, {
            videoBitsPerSecond: targetVideoBitrate,
            audioBitsPerSecond: 128000
          });
        } catch (mrErr2) {
          try {
            mediaRecorder = chosenMime
              ? new MediaRecorder(cameraStream, { mimeType: chosenMime })
              : new MediaRecorder(cameraStream);
          } catch (mrErr3) {
            mediaRecorder = new MediaRecorder(cameraStream);
          }
        }
      }

      const maxSafeBytes = Math.floor(MAX_VIDEO_SIZE * 0.92);
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunks.push(e.data);
          recordedApproxBytes += e.data.size;
          if (recordedApproxBytes >= maxSafeBytes && mediaRecorder.state === 'recording') {
            stopRecording(true);
            showToast(`Clip listo en el tamaño óptimo (máx. ${MAX_VIDEO_SIZE_MB} MB).`, 'success', 'Video listo');
          }
        }
      };

      mediaRecorder.onstop = () => {
        clearInterval(recordTimerInterval);
        if (cameraRecBadge) cameraRecBadge.style.display = 'none';
        if (btnCameraRecord) btnCameraRecord.classList.remove('recording');
        if (btnCamModePhoto) btnCamModePhoto.disabled = false;
        if (btnCamModeVideo) btnCamModeVideo.disabled = false;

        const blobType = (mediaRecorder && mediaRecorder.mimeType) || chosenMime || 'video/webm';
        const blob = new Blob(recordedChunks, { type: blobType });
        if (blob.size <= 0) {
          if (pendingFinishAfterRecord) {
            pendingFinishAfterRecord = false;
            finishCameraSessionToReview();
          }
          return;
        }

        const ext = blobType.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `boda_video_${Date.now()}.${ext}`, { type: blobType.split(';')[0] });
        file._recordedDuration = Math.max(1, Math.min(recordSeconds || 1, MAX_VIDEO_DURATION));
        if (recordedPosterBlob) {
          file._recordedThumbBlob = recordedPosterBlob;
        }

        const queueEntry = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          draftId: null,
          file,
          type: 'video',
          previewUrl: URL.createObjectURL(file)
        };
        capturedQueue.push(queueEntry);
        renderCaptureTray();

        const savePromise = addFilesToStandby([file], { silent: true })
          .then(({ addedItems, errors }) => {
            if (errors.length > 0) {
              const idx = capturedQueue.findIndex((x) => x.id === queueEntry.id);
              if (idx !== -1) {
                try { URL.revokeObjectURL(capturedQueue[idx].previewUrl); } catch (e) {}
                capturedQueue.splice(idx, 1);
                renderCaptureTray();
              }
              showToast(errors[0], 'warning', 'Video no guardado');
              return;
            }
            const savedDraft = addedItems[0] || null;
            if (!savedDraft) return;
            if (!capturedQueue.some((x) => x.id === queueEntry.id)) {
              deleteStandbyItem(savedDraft.id, { skipConfirm: true, silent: true });
              return;
            }
            queueEntry.draftId = savedDraft.id;
            if (!sessionCaptureIds.includes(savedDraft.id)) {
              sessionCaptureIds.push(savedDraft.id);
            }
          })
          .catch(() => {})
          .finally(() => {
            pendingCaptureSaves.delete(savePromise);
            if (pendingFinishAfterRecord) {
              pendingFinishAfterRecord = false;
              finishCameraSessionToReview();
            }
          });
        pendingCaptureSaves.add(savePromise);
      };

      try {
        mediaRecorder.start(2500);
      } catch (startErr) {
        mediaRecorder.start();
      }
      if (btnCameraRecord) btnCameraRecord.classList.add('recording');
      if (cameraRecBadge) cameraRecBadge.style.display = 'flex';
      if (btnCamModePhoto) btnCamModePhoto.disabled = true;
      if (btnCamModeVideo) btnCamModeVideo.disabled = true;

      recordSeconds = 0;
      if (cameraRecTimer) cameraRecTimer.textContent = '00:00';
      recordTimerInterval = setInterval(() => {
        recordSeconds++;
        if (cameraRecTimer) cameraRecTimer.textContent = formatDurationMMSS(recordSeconds);
        if (recordSeconds >= MAX_VIDEO_DURATION) {
          stopRecording(true);
        }
      }, 1000);
    } catch (err) {
      showToast('Tu navegador no permite grabar video en vivo desde aquí.', 'error', 'Video no compatible');
    }
  }

  function stopRecording(save = true) {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      if (!save) {
        mediaRecorder.ondataavailable = null;
        mediaRecorder.onstop = null;
      }
      try { mediaRecorder.stop(); } catch (e) {}
    }
    clearInterval(recordTimerInterval);
    if (cameraRecBadge) cameraRecBadge.style.display = 'none';
    if (btnCameraRecord) btnCameraRecord.classList.remove('recording');
    if (btnCamModePhoto) btnCamModePhoto.disabled = false;
    if (btnCamModeVideo) btnCamModeVideo.disabled = false;
  }

  function isPrivateOrLocalHost(host) {
    if (!host) return true;
    const h = String(host).toLowerCase();
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local')) return true;
    if (/^10\./.test(h) || /^192\.168\./.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
    return false;
  }

  function tryUpgradePublicHttpToHttps() {
    if (window.location.protocol === 'http:' && !isPrivateOrLocalHost(window.location.hostname)) {
      window.location.replace('https://' + window.location.host + window.location.pathname + window.location.search + window.location.hash);
      return true;
    }
    return false;
  }

  // Listeners de los 3 botones principales en /camara
  if (btnLivePhotoCamera) {
    btnLivePhotoCamera.addEventListener('click', () => {
      if (isUploadClosed()) {
        showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
        applyUploadClosedUI();
        return;
      }
      if (!canUseLiveCamera()) {
        if (tryUpgradePublicHttpToHttps()) return;
        sessionCaptureMode = 'photo';
        sessionUsedNativeCamera = true;
        if (!isSecureCameraContext()) {
          showToast('Tu navegador bloquea la cámara continua en HTTP. Abre el sitio en HTTPS para tomar varias fotos seguidas.', 'info', 'Requiere HTTPS');
        }
        openNativeCamera('photo');
        return;
      }
      openLiveCamera('photo');
    });
  }
  if (btnLiveVideoCamera) {
    btnLiveVideoCamera.addEventListener('click', () => {
      if (isUploadClosed()) {
        showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
        applyUploadClosedUI();
        return;
      }
      if (!canUseLiveCamera() || typeof MediaRecorder === 'undefined') {
        if (!canUseLiveCamera() && tryUpgradePublicHttpToHttps()) return;
        sessionCaptureMode = 'video';
        sessionUsedNativeCamera = true;
        if (!isSecureCameraContext()) {
          showToast('Tu navegador bloquea la cámara continua en HTTP. Abre el sitio en HTTPS para grabar varios videos seguidos.', 'info', 'Requiere HTTPS');
        }
        openNativeCamera('video');
        return;
      }
      openLiveCamera('video');
    });
  }
  if (btnCamModePhoto) {
    btnCamModePhoto.addEventListener('click', () => switchLiveCameraMode('photo'));
  }
  if (btnCamModeVideo) {
    btnCamModeVideo.addEventListener('click', () => switchLiveCameraMode('video'));
  }

  // Captura directa desde cámara nativa (respaldo si getUserMedia no está disponible o bloqueado)
  [inputNativePhotoCamera, inputNativeVideoCamera].forEach((nativeInput) => {
    if (!nativeInput) return;
    nativeInput.addEventListener('change', async () => {
      const files = Array.from(nativeInput.files || []);
      nativeInput.value = '';
      if (files.length === 0) return;

      sessionCaptureMode = nativeInput === inputNativeVideoCamera ? 'video' : 'photo';
      sessionUsedNativeCamera = true;
      const { addedItems, errors } = await addFilesToStandby(files, { silent: true });
      if (errors.length > 0) {
        showToast(errors[0], 'warning', 'Algunos archivos no se agregaron');
      }
      addedItems.forEach((item) => {
        if (!sessionCaptureIds.includes(item.id)) {
          sessionCaptureIds.push(item.id);
        }
      });
      if (sessionCaptureIds.length > 0) {
        openCaptureReview();
      }
    });
  });

  if (btnUploadFromDevice && inputUploadDevice) {
    btnUploadFromDevice.addEventListener('click', () => {
      if (isUploadClosed()) {
        showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
        applyUploadClosedUI();
        return;
      }
      inputUploadDevice.click();
    });

    // Subir desde galería del teléfono -> publicación directa sin caché temporal
    inputUploadDevice.addEventListener('change', () => {
      const files = Array.from(inputUploadDevice.files || []);
      inputUploadDevice.value = '';
      if (files.length > 0) {
        publishDirectFiles(files);
      }
    });
  }

  // Controles internos del visor de cámara en vivo
  if (btnCameraShutter) btnCameraShutter.addEventListener('click', snapLivePhoto);
  if (btnCameraRecord) {
    btnCameraRecord.addEventListener('click', () => {
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        stopRecording(true);
      } else {
        startLiveRecording();
      }
    });
  }
  if (btnCameraTorch) {
    btnCameraTorch.addEventListener('click', toggleCameraTorch);
  }
  if (btnCameraFlip) {
    btnCameraFlip.addEventListener('click', () => {
      const next = currentFacingMode === 'environment' ? 'user' : 'environment';
      startLiveCameraStream(next);
    });
  }
  if (btnCameraClose) {
    btnCameraClose.addEventListener('click', () => {
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        stopRecording(false);
      }
      if (capturedQueue.length > 0 || pendingCaptureSaves.size > 0 || getSessionReviewItems().length > 0) {
        finishCameraSessionToReview();
      } else {
        closeLiveCamera();
      }
    });
  }
  if (btnCameraPermClose) btnCameraPermClose.addEventListener('click', closeLiveCamera);
  if (btnCameraPermCancel) btnCameraPermCancel.addEventListener('click', closeLiveCamera);
  if (cameraPermissionOverlay) {
    cameraPermissionOverlay.addEventListener('click', (e) => {
      if (e.target === cameraPermissionOverlay) closeLiveCamera();
    });
  }
  if (btnNativeCameraFallback) {
    btnNativeCameraFallback.addEventListener('click', () => {
      const mode = currentCameraMode;
      closeLiveCamera({ preserveSession: true });
      sessionUsedNativeCamera = true;
      openNativeCamera(mode);
    });
  }
  if (btnRetryCameraPermission) {
    btnRetryCameraPermission.addEventListener('click', async () => {
      if (!canUseLiveCamera()) {
        const mode = currentCameraMode;
        closeLiveCamera({ preserveSession: true });
        sessionUsedNativeCamera = true;
        openNativeCamera(mode);
        return;
      }
      btnRetryCameraPermission.disabled = true;
      btnRetryCameraPermission.textContent = 'Abriendo cámara...';
      const ok = await startLiveCameraStream(currentFacingMode);
      if (!ok) {
        btnRetryCameraPermission.disabled = false;
        btnRetryCameraPermission.textContent = 'Permitir y Abrir Cámara';
        showToast('Si el navegador bloquea la cámara, toca "Abrir Cámara del Teléfono".', 'info', 'Cámara alternativa');
      }
    });
  }
  if (btnPreviewClose) btnPreviewClose.addEventListener('click', closeCapturedItemPreview);
  if (btnPreviewRemove) {
    btnPreviewRemove.addEventListener('click', () => {
      if (previewingQueueId) removeCapturedItem(previewingQueueId);
    });
  }
  if (btnUploadCapturedBatch) {
    btnUploadCapturedBatch.addEventListener('click', () => {
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        pendingFinishAfterRecord = true;
        stopRecording(true);
        return;
      }
      finishCameraSessionToReview();
    });
  }

  // Tap-to-focus y Pinch-to-zoom en el visor de cámara
  if (liveCamViewport) {
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchThrottleTs = 0;

    liveCamViewport.addEventListener('click', (e) => {
      if (e.target !== cameraVideo && e.target !== liveCamViewport) return;
      if (cameraPermissionOverlay && cameraPermissionOverlay.style.display === 'flex') return;
      if (cameraItemPreview && cameraItemPreview.style.display === 'flex') return;
      showFocusRingAt(e.clientX, e.clientY);
    });

    liveCamViewport.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length === 2 && cameraZoomCapabilities) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchStartDist = Math.hypot(dx, dy);
        pinchStartZoom = currentCameraZoom || cameraZoomCapabilities.min;
      }
    }, { passive: true });

    liveCamViewport.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length === 2 && cameraZoomCapabilities && pinchStartDist > 10) {
        const now = Date.now();
        if (now - pinchThrottleTs < 50) return;
        pinchThrottleTs = now;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const ratio = dist / pinchStartDist;
        applyCameraZoom(pinchStartZoom * ratio);
      }
    }, { passive: true });

    liveCamViewport.addEventListener('touchend', (e) => {
      if (!e.touches || e.touches.length < 2) {
        pinchStartDist = 0;
      }
    }, { passive: true });
  }

  // Reanudar stream de cámara si el usuario vuelve de segundo plano (evita pantalla negra en iOS/Android)
  document.addEventListener('visibilitychange', () => {
    if (!liveCameraModal || !liveCameraModal.classList.contains('is-open')) return;
    if (document.hidden) {
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        stopRecording(true);
      }
      return;
    }
    const track = getActiveVideoTrack();
    if (!track || track.readyState === 'ended') {
      startLiveCameraStream(currentFacingMode);
    } else if (cameraVideo && cameraVideo.paused) {
      cameraVideo.play().catch(() => {});
    }
  });

  // Controles del modal de selección post-captura
  function reopenCameraFromReview() {
    closeCaptureReview({ silent: true, clearSession: false, keepBodyLocked: true });
    if (
      sessionUsedNativeCamera ||
      !canUseLiveCamera() ||
      (sessionCaptureMode === 'video' && typeof MediaRecorder === 'undefined')
    ) {
      document.body.style.overflow = '';
      openNativeCamera(sessionCaptureMode);
      return;
    }
    openLiveCamera(sessionCaptureMode, { preserveSession: true });
  }

  if (btnReviewCancelTop) {
    btnReviewCancelTop.addEventListener('click', () => closeCaptureReview());
  }
  if (btnReviewSaveLater) {
    btnReviewSaveLater.addEventListener('click', () => closeCaptureReview());
  }
  if (btnReviewCaptureMore) {
    btnReviewCaptureMore.addEventListener('click', reopenCameraFromReview);
  }
  if (btnReviewEmptyRetake) {
    btnReviewEmptyRetake.addEventListener('click', reopenCameraFromReview);
  }
  if (btnReviewSelectAll) {
    btnReviewSelectAll.addEventListener('click', selectAllSessionItems);
  }
  if (btnReviewDeselectAll) {
    btnReviewDeselectAll.addEventListener('click', deselectAllSessionItems);
  }
  if (btnReviewPublishNow) {
    btnReviewPublishNow.addEventListener('click', () => {
      if (isPublishingStandby) return;
      if (isUploadClosed()) {
        showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
        applyUploadClosedUI();
        return;
      }

      reconcileSessionSelectionWithQuota();
      const selected = getSelectedSessionItems();
      if (selected.length === 0) {
        showToast('Selecciona al menos una foto o video para publicar.', 'warning', 'Nada seleccionado');
        return;
      }

      if (!currentGuest) {
        pendingReviewPublishIds = selected.map((x) => x.id);
        promptGuestName(true);
        showToast('Escribe tu nombre para publicar tus recuerdos al instante.', 'info', 'Identifícate');
        return;
      }

      closeCaptureReview({ silent: true, clearSession: true });
      publishStandbyItems(selected, { skipConfirm: true });
    });
  }

  // =====================================================================
  // 8B. CARRETE TEMPORAL EN ESPERA (INDEXEDDB + VINCULACIÓN A COOKIES)
  // =====================================================================
  function getCookieValue(name) {
    const encodedName = `${encodeURIComponent(name)}=`;
    const parts = (document.cookie || '').split(';');
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i].trim();
      if (part.indexOf(encodedName) === 0) {
        return decodeURIComponent(part.slice(encodedName.length));
      }
    }
    return '';
  }

  function setCookieValue(name, value, days = 30) {
    try {
      const expires = new Date(Date.now() + days * 86400 * 1000).toUTCString();
      document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
    } catch (e) {}
  }

  function openStandbyDB() {
    if (standbyDb) return Promise.resolve(standbyDb);
    if (typeof window.indexedDB === 'undefined') {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(STANDBY_DB_NAME, STANDBY_DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('drafts')) {
            db.createObjectStore('drafts', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('meta')) {
            db.createObjectStore('meta', { keyPath: 'key' });
          }
        };
        req.onsuccess = (e) => {
          standbyDb = e.target.result;
          resolve(standbyDb);
        };
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  }

  function idbRequest(storeName, mode, operation) {
    return openStandbyDB().then((db) => {
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          const req = operation(store);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (err) {
          resolve(null);
        }
      });
    });
  }

  async function ensureStandbyCookieSession() {
    let sid = getCookieValue(STANDBY_COOKIE_NAME);
    if (!sid) {
      sid = `sid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      setCookieValue(STANDBY_COOKIE_NAME, sid, 30);
    }
    const verified = getCookieValue(STANDBY_COOKIE_NAME) === sid;
    await idbRequest('meta', 'readwrite', (s) => s.put({ key: 'session', sid, cookieBound: verified }));
  }

  function toSerializableDraft(item) {
    return {
      id: item.id,
      file: item.file,
      name: item.name,
      mimeType: item.mimeType,
      type: item.type,
      size: item.size,
      duration: item.duration,
      previewBlob: item.previewBlob || null,
      selected: Boolean(item.selected),
      createdAt: item.createdAt
    };
  }

  async function persistStandbyItem(item) {
    await ensureStandbyCookieSession();
    await idbRequest('drafts', 'readwrite', (s) => s.put(toSerializableDraft(item)));
  }

  async function removeStandbyRecordFromDB(id) {
    await idbRequest('drafts', 'readwrite', (s) => s.delete(id));
  }

  async function clearStandbyDB() {
    await idbRequest('drafts', 'readwrite', (s) => s.clear());
  }

  function revokeStandbyItemUrls(item) {
    if (!item) return;
    if (item.thumbUrl) {
      try { URL.revokeObjectURL(item.thumbUrl); } catch (e) {}
      item.thumbUrl = '';
    }
    if (item.fullUrl) {
      try { URL.revokeObjectURL(item.fullUrl); } catch (e) {}
      item.fullUrl = '';
    }
  }

  function createLightImagePreviewBlob(file) {
    return new Promise((resolve) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(file);
      const cleanup = () => {
        try { URL.revokeObjectURL(objUrl); } catch (e) {}
      };
      img.onload = () => {
        cleanup();
        try {
          const maxDim = 320;
          let w = img.naturalWidth || img.width || 320;
          let h = img.naturalHeight || img.height || 320;
          if (w > maxDim || h > maxDim) {
            const r = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * r));
            h = Math.max(1, Math.round(h * r));
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          c.toBlob((blob) => resolve(blob || null), 'image/jpeg', 0.68);
        } catch (err) {
          resolve(null);
        }
      };
      img.onerror = () => {
        cleanup();
        resolve(null);
      };
      img.src = objUrl;
    });
  }

  async function loadStandbyFromCache() {
    if (!standbyGrid) return;
    const db = await openStandbyDB();
    if (!db) {
      renderStandbyGrid();
      return;
    }

    const sessionMeta = await idbRequest('meta', 'readonly', (s) => s.get('session'));
    const cookieSid = getCookieValue(STANDBY_COOKIE_NAME);

    // Si el usuario eliminó las cookies del navegador, limpiar también las fotos/videos en caché local
    if (sessionMeta && sessionMeta.cookieBound && (!cookieSid || cookieSid !== sessionMeta.sid)) {
      await clearStandbyDB();
      await idbRequest('meta', 'readwrite', (s) => s.delete('session'));
      standbyItems = [];
      updateQuotaUI();
      renderStandbyGrid();
      return;
    }

    const records = await idbRequest('drafts', 'readonly', (s) => s.getAll());
    standbyItems.forEach(revokeStandbyItemUrls);
    standbyItems = [];

    if (Array.isArray(records) && records.length > 0) {
      records.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      standbyItems = records
        .filter((rec) => rec && rec.id && rec.file)
        .map((rec) => {
          const thumbSource = rec.previewBlob || (rec.type === 'image' ? rec.file : null);
          return {
            id: String(rec.id),
            file: rec.file,
            name: rec.name || 'recuerdo',
            mimeType: rec.mimeType || (rec.file && rec.file.type) || '',
            type: rec.type === 'video' ? 'video' : 'image',
            size: Number(rec.size || (rec.file && rec.file.size) || 0),
            duration: typeof rec.duration === 'number' ? rec.duration : null,
            previewBlob: rec.previewBlob || null,
            selected: Boolean(rec.selected),
            createdAt: Number(rec.createdAt || Date.now()),
            thumbUrl: thumbSource ? URL.createObjectURL(thumbSource) : '',
            fullUrl: ''
          };
        });
    }

    reconcileStandbySelectionWithQuota();
    updateQuotaUI();
    renderStandbyGrid();
  }

  function reconcileStandbySelectionWithQuota() {
    // Sin límite de fotos ni videos por invitado.
  }

  async function addFilesToStandby(rawFiles, options = {}) {
    const files = Array.from(rawFiles || []);
    if (files.length === 0) return { addedItems: [], errors: [] };

    if (isUploadClosed()) {
      if (!options.silent) {
        showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
      }
      applyUploadClosedUI();
      return { addedItems: [], errors: [UPLOAD_CLOSED_MSG] };
    }

    const addedItems = [];
    const errors = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const isVid = isVideoFile(f);
      const isImg = isImageFile(f);

      if (!isVid && !isImg) {
        errors.push(`${f.name || 'Archivo'}: formato no compatible.`);
        continue;
      }

      let duration = null;
      let previewBlob = null;

      if (isVid) {
        if (f.size > MAX_VIDEO_SIZE) {
          const mb = (f.size / (1024 * 1024)).toFixed(1);
          errors.push(`"${f.name || 'Video'}" pesa ${mb} MB y el máximo permitido es de ${MAX_VIDEO_SIZE_MB} MB.`);
          continue;
        }
        if (f._recordedThumbBlob && typeof f._recordedDuration === 'number' && f._recordedDuration > 0) {
          duration = Math.min(f._recordedDuration, MAX_VIDEO_DURATION);
          previewBlob = f._recordedThumbBlob;
        } else {
          try {
            const meta = await extractVideoMetadataAndThumb(f);
            duration = meta.duration;
            previewBlob = meta.thumbFile;
          } catch (vidErr) {
            errors.push((vidErr && vidErr.message) || 'No se pudo validar el video seleccionado.');
            continue;
          }
        }
      } else {
        previewBlob = await createLightImagePreviewBlob(f);
      }

      const thumbSource = previewBlob || (isImg ? f : null);
      const item = {
        id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        name: f.name || (isVid ? `boda_video_${Date.now()}.mp4` : `boda_foto_${Date.now()}.jpg`),
        mimeType: f.type || (isVid ? normalizeVideoMime(f) : 'image/jpeg'),
        type: isVid ? 'video' : 'image',
        size: Number(f.size || 0),
        duration,
        previewBlob,
        selected: true,
        createdAt: Date.now() + i,
        thumbUrl: thumbSource ? URL.createObjectURL(thumbSource) : '',
        fullUrl: ''
      };

      standbyItems.unshift(item);
      addedItems.push(item);
      await persistStandbyItem(item);
    }

    updateQuotaUI();
    renderStandbyGrid();

    if (!options.silent) {
      if (addedItems.length > 0) {
        showToast(
          addedItems.length === 1
            ? '1 recuerdo guardado en espera. Elige tus favoritos y pulsa Publicar.'
            : `${addedItems.length} recuerdos guardados en espera. Selecciona tus mejores y pulsa Publicar.`,
          'success',
          'En espera'
        );
        if (options.scrollToStandby && standbySection) {
          standbySection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      if (errors.length > 0) {
        showToast(errors[0], 'warning', 'Algunos archivos no se agregaron');
      }
    }

    return { addedItems, errors };
  }

  function toggleStandbySelection(id) {
    const item = standbyItems.find((x) => x.id === id);
    if (!item || isPublishingStandby) return false;

    item.selected = !item.selected;
    persistStandbyItem(item).catch(() => {});
    updateQuotaUI();
    renderStandbyGrid();
    if (captureReviewModal && captureReviewModal.classList.contains('is-open')) {
      renderCaptureReview();
    }
    return true;
  }

  async function deleteStandbyItem(id, options = {}) {
    const idx = standbyItems.findIndex((x) => x.id === id);
    if (idx === -1) return;

    if (!options.skipConfirm) {
      const confirmed = await showConfirmDialog({
        title: '¿Quitar de espera?',
        message: 'Esta captura se eliminará de tu carrete temporal en este dispositivo.',
        confirmText: 'Sí, quitar',
        cancelText: 'Conservar',
        variant: 'danger'
      });
      if (!confirmed) return;
    }

    const [removed] = standbyItems.splice(idx, 1);
    sessionCaptureIds = sessionCaptureIds.filter((sid) => sid !== id);
    revokeStandbyItemUrls(removed);
    await removeStandbyRecordFromDB(id);

    updateQuotaUI();
    renderStandbyGrid();
    if (captureReviewModal && captureReviewModal.classList.contains('is-open')) {
      renderCaptureReview();
    }

    if (!options.silent) {
      showToast('Captura quitada del carrete en espera.', 'info', 'Eliminada');
    }
  }

  function autoSelectStandbyItems() {
    if (isPublishingStandby || standbyItems.length === 0) return;
    const changed = [];

    for (let i = 0; i < standbyItems.length; i++) {
      const item = standbyItems[i];
      if (item.selected) continue;
      item.selected = true;
      changed.push(item);
    }

    changed.forEach((item) => persistStandbyItem(item).catch(() => {}));
    updateQuotaUI();
    renderStandbyGrid();
  }

  function deselectAllStandbyItems() {
    if (isPublishingStandby) return;
    standbyItems.forEach((item) => {
      if (item.selected) {
        item.selected = false;
        persistStandbyItem(item).catch(() => {});
      }
    });
    updateQuotaUI();
    renderStandbyGrid();
  }

  async function clearAllStandbyItems() {
    if (isPublishingStandby || standbyItems.length === 0) return;
    const confirmed = await showConfirmDialog({
      title: '¿Vaciar carrete en espera?',
      message: `Se eliminarán las ${standbyItems.length} capturas temporales guardadas en este navegador. Tus recuerdos ya publicados no se verán afectados.`,
      confirmText: 'Sí, vaciar todo',
      cancelText: 'Cancelar',
      variant: 'danger'
    });
    if (!confirmed) return;

    standbyItems.forEach(revokeStandbyItemUrls);
    standbyItems = [];
    await clearStandbyDB();
    updateQuotaUI();
    renderStandbyGrid();
    showToast('Se vació tu carrete en espera.', 'info', 'Carrete vacío');
  }

  function renderStandbyGrid() {
    if (!standbyGrid) return;
    standbyGrid.innerHTML = '';

    const total = standbyItems.length;
    const selectedItems = getSelectedStandbyItems();
    const selectedCount = selectedItems.length;
    const selectedVideos = getSelectedStandbyVideoCount();

    if (standbyTotalBadge) {
      standbyTotalBadge.textContent = `${total} ${total === 1 ? 'guardado' : 'guardados'}`;
    }

    if (total === 0) {
      if (standbyEmpty) standbyEmpty.style.display = 'block';
      if (standbyToolbar) standbyToolbar.style.display = 'none';
      return;
    }

    if (standbyEmpty) standbyEmpty.style.display = 'none';
    if (standbyToolbar) standbyToolbar.style.display = 'flex';

    if (standbySelectionSummary) {
      const vidPart = selectedVideos > 0 ? ` · ${selectedVideos} ${selectedVideos === 1 ? 'video' : 'videos'}` : '';
      standbySelectionSummary.textContent = `${selectedCount} de ${total} elegidos${vidPart}`;
    }

    if (btnPublishStandby) {
      btnPublishStandby.disabled = isPublishingStandby || selectedCount === 0 || isUploadClosed();
    }
    if (btnPublishStandbyCount) {
      btnPublishStandbyCount.textContent = String(selectedCount);
    }
    if (btnPublishStandbyLabel) {
      btnPublishStandbyLabel.textContent = isPublishingStandby
        ? 'Publicando...'
        : (selectedCount === 1 ? 'Publicar recuerdo' : 'Publicar seleccionados');
    }

    // Asignar número de orden a los elementos seleccionados
    standbyItems.forEach((item, index) => {
      const tile = document.createElement('div');
      const isSelected = Boolean(item.selected);
      tile.className = `standby-tile${isSelected ? ' is-selected' : ''}`;
      tile.style.animationDelay = `${Math.min(index * 28, 280)}ms`;
      tile.setAttribute('role', 'button');
      tile.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

      const isVideo = item.type === 'video';
      const durLabel = isVideo && item.duration ? ` · ${Math.round(item.duration)}s` : '';

      tile.innerHTML = `
        ${item.thumbUrl
          ? `<img src="${escapeHtml(item.thumbUrl)}" alt="${escapeHtml(item.name)}" loading="lazy" decoding="async" />`
          : `<video muted playsinline preload="metadata"></video>`
        }
        <span class="standby-select-badge" aria-hidden="true">${isSelected ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>' : ''}</span>
        <button type="button" class="standby-delete-btn" title="Quitar de espera" aria-label="Quitar captura">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        </button>
        ${isVideo ? `<span class="standby-vid-pill">VID${escapeHtml(durLabel)}</span>` : ''}
        <button type="button" class="standby-preview-btn" title="Ver en pantalla completa" aria-label="Ver en pantalla completa">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
        </button>
      `;

      if (!item.thumbUrl && isVideo) {
        const vEl = tile.querySelector('video');
        if (vEl) {
          if (!item.fullUrl) item.fullUrl = URL.createObjectURL(item.file);
          vEl.src = item.fullUrl;
        }
      }

      tile.addEventListener('click', (e) => {
        if (e.target.closest('.standby-delete-btn')) {
          e.stopPropagation();
          deleteStandbyItem(item.id);
          return;
        }
        if (e.target.closest('.standby-preview-btn')) {
          e.stopPropagation();
          openLightboxAtIndex(index, standbyItems, 'standby');
          return;
        }
        toggleStandbySelection(item.id);
      });

      standbyGrid.appendChild(tile);
    });
  }

  if (btnStandbyAutoSelect) {
    btnStandbyAutoSelect.addEventListener('click', autoSelectStandbyItems);
  }
  if (btnStandbyDeselectAll) {
    btnStandbyDeselectAll.addEventListener('click', deselectAllStandbyItems);
  }
  if (btnStandbyClearAll) {
    btnStandbyClearAll.addEventListener('click', clearAllStandbyItems);
  }
  if (btnPublishStandby) {
    btnPublishStandby.addEventListener('click', () => {
      publishSelectedStandby();
    });
  }

  // =====================================================================
  // 9. PUBLICACIÓN DIRECTA A CLOUDFLARE R2 (CONVERSIÓN FRONTEND + PRESIGNED PUT)
  // =====================================================================
  function putBlobToPresignedUrl(url, blob, headers, onProgress) {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', url, true);

      if (headers && typeof headers === 'object') {
        Object.keys(headers).forEach((key) => {
          xhr.setRequestHeader(key, headers[key]);
        });
      }

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          onProgress(e.loaded / e.total);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve({ ok: true });
        } else {
          resolve({ ok: false, error: `Error al subir a la nube (HTTP ${xhr.status}).` });
        }
      };

      xhr.onerror = () => resolve({ ok: false, error: 'Error de conexión o CORS al subir a Cloudflare R2.' });
      xhr.send(blob);
    });
  }

  async function uploadPreparedMediaToR2(prepared, onProgress) {
    const authHeaders = { 'Content-Type': 'application/json' };
    if (currentGuest && currentGuest.token) {
      authHeaders['X-Guest-Token'] = currentGuest.token;
    }

    // Paso 1: Solicitar Presigned PUT URLs a PHP (metadatos pequeños)
    let presignData;
    try {
      const presignRes = await fetch('/api/media/presign', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          media_type: prepared.mediaType,
          mime_type: prepared.mimeType,
          file_size: prepared.mainFile.size,
          original_name: prepared.originalName,
          thumb_mime_type: prepared.thumbMimeType,
          thumb_size: prepared.thumbFile.size,
          duration: prepared.duration
        })
      });
      presignData = await presignRes.json();
      syncUploadDeadlineFromApi(presignData);
      if (!presignRes.ok || !presignData.success) {
        return { ok: false, res: presignData || { error: 'No se pudo autorizar la subida.' } };
      }
    } catch (err) {
      return { ok: false, res: { error: 'Error de conexión con el servidor al preparar la subida.' } };
    }

    if (onProgress) onProgress(0.05);

    // Paso 2a: Subir thumbnail directamente a Cloudflare R2
    const thumbPut = await putBlobToPresignedUrl(
      presignData.thumb_upload.url,
      prepared.thumbFile,
      presignData.thumb_upload.headers,
      (f) => {
        if (onProgress) onProgress(0.05 + f * 0.10);
      }
    );
    if (!thumbPut.ok) {
      return { ok: false, res: { error: thumbPut.error || 'No se pudo subir la miniatura a la nube.' } };
    }

    // Paso 2b: Subir archivo principal directamente a Cloudflare R2
    const mainPut = await putBlobToPresignedUrl(
      presignData.main_upload.url,
      prepared.mainFile,
      presignData.main_upload.headers,
      (f) => {
        if (onProgress) onProgress(0.15 + f * 0.78);
      }
    );
    if (!mainPut.ok) {
      return { ok: false, res: { error: mainPut.error || 'No se pudo subir el archivo a la nube.' } };
    }

    if (onProgress) onProgress(0.95);

    // Paso 3: Confirmar en PHP (HeadObject + INSERT en MySQL con URLs de R2)
    try {
      const confirmRes = await fetch('/api/media/confirm', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ upload_token: presignData.upload_token })
      });
      const confirmData = await confirmRes.json();
      syncUploadDeadlineFromApi(confirmData);
      if (onProgress) onProgress(1);
      return { ok: confirmRes.status === 201 && confirmData.success, res: confirmData };
    } catch (err) {
      return { ok: false, res: { error: 'Error de conexión al confirmar tu recuerdo.' } };
    }
  }

  async function publishSelectedStandby() {
    if (isPublishingStandby) return;

    if (isUploadClosed()) {
      showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
      applyUploadClosedUI();
      return;
    }

    reconcileStandbySelectionWithQuota();
    const selected = getSelectedStandbyItems();

    if (selected.length === 0) {
      showToast('Selecciona al menos un recuerdo de tu carrete en espera para publicar.', 'warning', 'Nada seleccionado');
      return;
    }

    if (!currentGuest) {
      pendingPublishStandby = true;
      promptGuestName(true);
      showToast('Escribe tu nombre para publicar tus recuerdos en el álbum.', 'info', 'Identifícate');
      return;
    }

    await publishStandbyItems(selected, { skipConfirm: true });
  }

  async function publishStandbyItems(selected, options = {}) {
    if (isPublishingStandby || !Array.isArray(selected) || selected.length === 0) return;

    if (isUploadClosed()) {
      showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
      applyUploadClosedUI();
      return;
    }

    if (!options.skipConfirm) {
      const vidCount = selected.filter((i) => i.type === 'video').length;
      const summaryText = selected.length === 1
        ? 'Se optimizará y publicará 1 recuerdo en la galería para que Michelle, René y todos los invitados puedan verlo.'
        : `Se optimizarán y publicarán ${selected.length} recuerdos${vidCount > 0 ? ` (incluyendo ${vidCount} ${vidCount === 1 ? 'video' : 'videos'})` : ''} en la galería pública de la boda.`;

      const confirmed = await showConfirmDialog({
        title: selected.length === 1 ? '¿Publicar este recuerdo?' : `¿Publicar ${selected.length} recuerdos?`,
        message: summaryText,
        confirmText: 'Sí, publicar ahora',
        cancelText: 'Seguir eligiendo',
        variant: 'success'
      });
      if (!confirmed) return;
    }

    isPublishingStandby = true;
    renderStandbyGrid();

    if (uploadProgress) {
      uploadProgress.style.display = 'block';
      uploadProgress.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (progressBarFill) progressBarFill.style.width = '4%';

    let uploadedOk = 0;
    const skippedErrors = [];

    for (let i = 0; i < selected.length; i++) {
      const draftItem = selected[i];
      const idxLabel = `${i + 1} de ${selected.length}`;
      const isVid = draftItem.type === 'video';

      // Reconstruir objeto File limpio desde IndexedDB (preservando nombre, tipo y duración grabada)
      const fileForUpload = new File(
        [draftItem.file],
        draftItem.name || (isVid ? `boda_video_${Date.now()}.mp4` : `boda_foto_${Date.now()}.jpg`),
        { type: draftItem.mimeType || (draftItem.file && draftItem.file.type) || (isVid ? 'video/mp4' : 'image/jpeg') }
      );
      if (isVid && typeof draftItem.duration === 'number' && draftItem.duration > 0) {
        fileForUpload._recordedDuration = draftItem.duration;
      }
      if (isVid && draftItem.previewBlob) {
        fileForUpload._recordedThumbBlob = draftItem.previewBlob;
      }

      if (progressText) {
        progressText.textContent = isVid
          ? `Validando video y portada ${idxLabel}...`
          : `Optimizando foto a WebP ${idxLabel}...`;
      }

      let prepared;
      try {
        prepared = isVid
          ? await processVideoForUpload(fileForUpload)
          : await processImageForUpload(fileForUpload);
      } catch (procErr) {
        skippedErrors.push((procErr && procErr.message) || 'No se pudo procesar el archivo.');
        continue;
      }

      const { ok, res } = await uploadPreparedMediaToR2(prepared, (fraction) => {
        const overall = Math.min(100, Math.max(4, Math.round(((i + fraction) / selected.length) * 100)));
        if (progressBarFill) progressBarFill.style.width = `${overall}%`;
        if (progressText) progressText.textContent = `Publicando ${idxLabel} · ${overall}%`;
      });

      if (ok) {
        uploadedOk++;
        // Quitar del caché en espera solo cuando se confirmó exitosamente en R2 y MySQL
        const liveIdx = standbyItems.findIndex((x) => x.id === draftItem.id);
        if (liveIdx !== -1) {
          const [removed] = standbyItems.splice(liveIdx, 1);
          revokeStandbyItemUrls(removed);
        }
        sessionCaptureIds = sessionCaptureIds.filter((sid) => sid !== draftItem.id);
        await removeStandbyRecordFromDB(draftItem.id);

        if (currentGuest) {
          if (res.guest_item_count !== undefined) currentGuest.item_count = res.guest_item_count;
          if (res.guest_video_count !== undefined) currentGuest.video_count = res.guest_video_count;
          updateQuotaUI();
        }
      } else {
        skippedErrors.push((res && res.error) || 'Error al publicar archivo');
        if (res && res.uploads_closed) {
          break;
        }
      }
    }

    isPublishingStandby = false;
    if (uploadProgress) uploadProgress.style.display = 'none';
    if (progressBarFill) progressBarFill.style.width = '0%';

    reconcileStandbySelectionWithQuota();
    updateQuotaUI();
    renderStandbyGrid();

    if (uploadedOk > 0) {
      showToast(
        uploadedOk === 1
          ? '¡Tu recuerdo se publicó en el álbum de la boda! Ya todos pueden verlo.'
          : `¡${uploadedOk} recuerdos publicados en el álbum! Ya todos los invitados pueden verlos.`,
        'success',
        uploadedOk === 1 ? 'Recuerdo publicado' : 'Recuerdos publicados'
      );
      if (myUploadsGrid) loadMyUploads();
      if (galleryGrid) loadGallery(false);
    }

    if (skippedErrors.length > 0) {
      showToast(skippedErrors[0], 'error', 'Algunos archivos no se publicaron');
    }
  }

  async function publishDirectFiles(rawFiles) {
    const files = Array.from(rawFiles || []);
    if (files.length === 0 || isPublishingStandby) return;

    if (isUploadClosed()) {
      showToast(UPLOAD_CLOSED_MSG, 'warning', 'Subidas cerradas');
      applyUploadClosedUI();
      return;
    }

    if (!currentGuest) {
      pendingGalleryPublishFiles = files;
      promptGuestName(true);
      showToast('Escribe tu nombre para publicar tus fotos y videos al instante.', 'info', 'Identifícate');
      return;
    }

    const queue = [];
    const skippedErrors = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const isVid = isVideoFile(f);
      const isImg = isImageFile(f);

      if (!isVid && !isImg) {
        skippedErrors.push(`${f.name || 'Archivo'}: formato no compatible.`);
        continue;
      }
      if (isVid && f.size > MAX_VIDEO_SIZE) {
        const mb = (f.size / (1024 * 1024)).toFixed(1);
        skippedErrors.push(`"${f.name || 'Video'}" pesa ${mb} MB y el máximo permitido es de ${MAX_VIDEO_SIZE_MB} MB.`);
        continue;
      }

      queue.push({ file: f, isVid });
    }

    if (queue.length === 0) {
      if (skippedErrors.length > 0) {
        showToast(skippedErrors[0], 'warning', 'No se pudieron subir');
      }
      return;
    }

    isPublishingStandby = true;
    renderStandbyGrid();

    if (uploadProgress) {
      uploadProgress.style.display = 'block';
      uploadProgress.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (progressBarFill) progressBarFill.style.width = '4%';

    let uploadedOk = 0;

    for (let i = 0; i < queue.length; i++) {
      const { file, isVid } = queue[i];
      const idxLabel = `${i + 1} de ${queue.length}`;

      if (progressText) {
        progressText.textContent = isVid
          ? `Validando video y portada ${idxLabel}...`
          : `Optimizando foto a WebP ${idxLabel}...`;
      }

      let prepared;
      try {
        prepared = isVid
          ? await processVideoForUpload(file)
          : await processImageForUpload(file);
      } catch (procErr) {
        skippedErrors.push((procErr && procErr.message) || 'No se pudo procesar el archivo.');
        continue;
      }

      const { ok, res } = await uploadPreparedMediaToR2(prepared, (fraction) => {
        const overall = Math.min(100, Math.max(4, Math.round(((i + fraction) / queue.length) * 100)));
        if (progressBarFill) progressBarFill.style.width = `${overall}%`;
        if (progressText) progressText.textContent = `Publicando ${idxLabel} · ${overall}%`;
      });

      if (ok) {
        uploadedOk++;
        if (currentGuest) {
          if (res.guest_item_count !== undefined) currentGuest.item_count = res.guest_item_count;
          if (res.guest_video_count !== undefined) currentGuest.video_count = res.guest_video_count;
          updateQuotaUI();
        }
      } else {
        skippedErrors.push((res && res.error) || 'Error al publicar archivo');
        if (res && res.uploads_closed) {
          break;
        }
      }
    }

    isPublishingStandby = false;
    if (uploadProgress) uploadProgress.style.display = 'none';
    if (progressBarFill) progressBarFill.style.width = '0%';

    reconcileStandbySelectionWithQuota();
    updateQuotaUI();
    renderStandbyGrid();

    if (uploadedOk > 0) {
      showToast(
        uploadedOk === 1
          ? '¡Tu recuerdo se publicó en el álbum de la boda! Ya todos pueden verlo.'
          : `¡${uploadedOk} recuerdos publicados en el álbum! Ya todos los invitados pueden verlos.`,
        'success',
        uploadedOk === 1 ? 'Recuerdo publicado' : 'Recuerdos publicados'
      );
      if (myUploadsGrid) loadMyUploads();
      if (galleryGrid) loadGallery(false);
    }

    if (skippedErrors.length > 0) {
      showToast(skippedErrors[0], 'warning', 'Algunos archivos no se publicaron');
    }
  }

  // =====================================================================
  // 10. GESTIÓN DE MIS FOTOS Y VIDEOS PUBLICADOS (EN /camara)
  // =====================================================================
  async function loadMyUploads(append = false) {
    if (!myUploadsGrid) return;
    if (!currentGuest) {
      myMediaCache = [];
      myUploadsPage = 1;
      myUploadsHasMore = false;
      renderMyUploads([]);
      if (myUploadsPaginationFooter) myUploadsPaginationFooter.style.display = 'none';
      return;
    }
    if (myUploadsLoading) return;

    const targetPage = append ? myUploadsPage + 1 : 1;
    myUploadsLoading = true;
    if (btnLoadMoreMyUploads) btnLoadMoreMyUploads.disabled = true;

    try {
      const res = await fetch(`/api/media?filter=my&page=${targetPage}&limit=${MY_UPLOADS_PAGE_SIZE}`, {
        headers: currentGuest.token ? { 'X-Guest-Token': currentGuest.token } : {}
      });
      const data = await res.json();
      syncUploadDeadlineFromApi(data);
      if (data.success && Array.isArray(data.items)) {
        if (append) {
          const existingIds = new Set(myMediaCache.map((entry) => Number(entry.id)));
          data.items.forEach((item) => {
            if (!existingIds.has(Number(item.id))) {
              myMediaCache.push(item);
            }
          });
        } else {
          myMediaCache = data.items;
        }
        myUploadsPage = Number(data.page || targetPage);
        myUploadsHasMore = Boolean(data.has_more);

        if (data.guest_item_count !== undefined) {
          currentGuest.item_count = data.guest_item_count;
        }
        if (data.guest_video_count !== undefined) {
          currentGuest.video_count = data.guest_video_count;
        }
        reconcileStandbySelectionWithQuota();
        updateQuotaUI();
        renderStandbyGrid();
        renderMyUploads(myMediaCache);
        if (myUploadsPaginationFooter) {
          myUploadsPaginationFooter.style.display = myUploadsHasMore ? 'flex' : 'none';
        }
      }
    } catch (e) {
      console.error('Error cargando mis recuerdos:', e);
    } finally {
      myUploadsLoading = false;
      if (btnLoadMoreMyUploads) btnLoadMoreMyUploads.disabled = false;
    }
  }

  function renderMyUploads(items) {
    if (!myUploadsGrid) return;
    myUploadsGrid.innerHTML = '';

    if (!items || items.length === 0) {
      if (myUploadsEmpty) myUploadsEmpty.style.display = 'block';
      return;
    }
    if (myUploadsEmpty) myUploadsEmpty.style.display = 'none';

    items.forEach((item, index) => {
      const tile = document.createElement('div');
      tile.className = 'my-upload-tile';
      tile.style.animationDelay = `${Math.min(index * 40, 360)}ms`;

      const isVideo = item.media_type === 'video';
      const thumbSrc = item.thumb_url || item.url;
      tile.innerHTML = `
        ${isVideo
          ? (item.thumb_url
              ? `<img src="${escapeHtml(item.thumb_url)}" alt="Portada de video" loading="lazy" decoding="async" /><span class="my-upload-badge-vid">Video</span>`
              : `<video src="${escapeHtml(item.url)}" muted playsinline preload="none"></video><span class="my-upload-badge-vid">Video</span>`)
          : `<img src="${escapeHtml(thumbSrc)}" alt="Mi recuerdo" loading="lazy" decoding="async" />`
        }
        <button type="button" class="my-upload-delete" title="Eliminar este recuerdo" aria-label="Eliminar recuerdo">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        </button>
      `;

      tile.addEventListener('click', (e) => {
        if (e.target.closest('.my-upload-delete')) {
          e.stopPropagation();
          deleteMyMedia(item.id);
          return;
        }
        openLightboxAtIndex(index, myMediaCache, 'myUploads');
      });

      myUploadsGrid.appendChild(tile);
    });
  }

  if (btnRefreshMyUploads) {
    btnRefreshMyUploads.addEventListener('click', () => {
      loadMyUploads(false);
      showToast('Actualizando tus recuerdos...', 'info', 'Sincronizando');
    });
  }
  if (btnLoadMoreMyUploads) {
    btnLoadMoreMyUploads.addEventListener('click', () => {
      loadMyUploads(true);
    });
  }

  // =====================================================================
  // 11. GALERÍA DE ALTA GAMA CON PAGINACIÓN Y SCROLL INFINITO (/galeria)
  // =====================================================================
  function formatTimeAgo(dateString) {
    if (!dateString) return 'Recién subido';
    const d = new Date(dateString.replace(' ', 'T'));
    if (isNaN(d.getTime())) return 'Hoy';
    const diff = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diff < 60) return 'Hace instantes';
    if (diff < 3600) return `Hace ${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `Hace ${Math.floor(diff / 3600)} h`;
    return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
  }

  function ensureGalleryPaginationElements() {
    if (!galleryGrid) return;
    if (!galleryPaginationFooter) {
      galleryPaginationFooter = document.createElement('div');
      galleryPaginationFooter.id = 'galleryPaginationFooter';
      galleryPaginationFooter.className = 'gallery-pagination-footer';
      galleryPaginationFooter.style.display = 'none';
      galleryPaginationFooter.innerHTML = `
        <div id="galleryLoadMoreIndicator" class="gallery-load-more-indicator" style="display:none;" role="status" aria-live="polite">
          <span class="gallery-spinner gallery-spinner-sm" aria-hidden="true"></span>
          <span>Cargando más recuerdos...</span>
        </div>
        <button type="button" id="btnLoadMoreGallery" class="btn-gallery-action btn-gallery-load-more" style="display:none;">
          Cargar más recuerdos
        </button>
        <div id="gallerySentinel" class="gallery-sentinel" aria-hidden="true"></div>
      `;
      galleryGrid.insertAdjacentElement('afterend', galleryPaginationFooter);
      galleryLoadMoreIndicator = document.getElementById('galleryLoadMoreIndicator');
      btnLoadMoreGallery = document.getElementById('btnLoadMoreGallery');
      gallerySentinel = document.getElementById('gallerySentinel');
    }
  }

  function createGalleryTile(item, batchIndex) {
    const tile = document.createElement('div');
    tile.className = 'gallery-grid-item';
    tile.dataset.mediaId = String(item.id);
    tile.tabIndex = 0;
    tile.setAttribute('aria-label', `Abrir recuerdo de ${item.guest_name || 'Invitado'}`);
    tile.addEventListener('keydown', (event) => {
      if (event.target === tile && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); tile.click(); }
    });
    tile.style.transitionDelay = `${Math.min(batchIndex * 35, 320)}ms`;

    const isVideo = item.media_type === 'video';
    const isOwner = item.is_owner || (currentGuest && Number(item.guest_id) === Number(currentGuest.id));
    const thumbSrc = item.thumb_url || item.url;
    const imgLoadAttrs = (galleryCurrentPage <= 1 && batchIndex < 6)
      ? 'loading="eager" fetchpriority="high" decoding="async"'
      : 'loading="lazy" decoding="async"';

    tile.innerHTML = `
      <div class="gallery-item-aspect">
        ${isVideo
          ? `${item.thumb_url
              ? `<img src="${escapeHtml(item.thumb_url)}" alt="Video de ${escapeHtml(item.guest_name)}" class="gallery-item-media" ${imgLoadAttrs} />`
              : `<video src="${escapeHtml(item.url)}" class="gallery-item-media" muted playsinline preload="none"></video>`}
             <div class="gallery-video-indicator"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg></div>`
          : `<img src="${escapeHtml(thumbSrc)}" alt="Recuerdo de ${escapeHtml(item.guest_name)}" class="gallery-item-media" ${imgLoadAttrs} />`
        }
        <div class="gallery-item-overlay">
          <div class="gallery-overlay-top">
            ${isOwner ? `<button type="button" class="gallery-owner-badge" title="Eliminar mi foto"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>` : ''}
          </div>
          <div class="gallery-overlay-bottom">
            <span class="gallery-item-author">${escapeHtml(item.guest_name || 'Invitado')}</span>
            <button type="button" class="gallery-item-like${item.has_liked ? ' liked' : ''}" title="Me gusta">
              <span class="like-heart">${item.has_liked ? '♥' : '♡'}</span>
              <span class="like-cnt">${item.likes_count || 0}</span>
            </button>
          </div>
        </div>
      </div>
    `;

    tile.addEventListener('click', (e) => {
      const likeBtn = e.target.closest('.gallery-item-like');
      if (likeBtn) {
        e.stopPropagation();
        toggleLike(item.id, likeBtn);
        return;
      }
      const delBtn = e.target.closest('.gallery-owner-badge');
      if (delBtn) {
        e.stopPropagation();
        deleteMyMedia(item.id);
        return;
      }
      const liveIndex = allMediaCache.findIndex((entry) => Number(entry.id) === Number(item.id));
      openLightboxAtIndex(liveIndex >= 0 ? liveIndex : 0, allMediaCache, 'gallery');
    });

    return tile;
  }

  function appendGalleryItems(items) {
    if (!galleryGrid || !Array.isArray(items) || items.length === 0) return;

    const fragment = document.createDocumentFragment();
    const newTiles = [];

    items.forEach((item, batchIndex) => {
      const tile = createGalleryTile(item, batchIndex);
      newTiles.push(tile);
      fragment.appendChild(tile);
    });

    galleryGrid.appendChild(fragment);
    layoutGalleryMosaic();

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        newTiles.forEach((tile) => tile.classList.add('visible'));
      });
    });
  }

  function initScrollNavigation() {
    const nav = document.getElementById('siteNav');
    if (!nav || document.body.classList.contains('page-guestbook')) return;
    let lastY = Math.max(0, window.scrollY);
    let pointerNearTop = false;
    let framePending = false;
    const show = () => nav.classList.remove('is-scroll-hidden');
    const update = () => {
      framePending = false;
      const y = Math.max(0, window.scrollY);
      const delta = y - lastY;
      const menuButton = document.getElementById('navHamburgerBtn');
      const menuOpen = menuButton && menuButton.getAttribute('aria-expanded') === 'true';
      if (y <= nav.offsetHeight || pointerNearTop || nav.contains(document.activeElement) || menuOpen) {
        show(); lastY = y; return;
      }
      if (Math.abs(delta) < 6) return;
      nav.classList.toggle('is-scroll-hidden', delta > 0);
      lastY = y;
    };
    window.addEventListener('scroll', () => {
      if (!framePending) { framePending = true; requestAnimationFrame(update); }
    }, { passive: true });
    document.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      pointerNearTop = event.clientY <= nav.offsetHeight + 16;
      if (pointerNearTop) show();
    }, { passive: true });
    document.addEventListener('pointerleave', () => { pointerNearTop = false; });
    nav.addEventListener('focusin', show);
  }

  function getGalleryTileSpan(width, index, sparse, rowSize = 20, rowGap = 10) {
    // Ciclo equilibrado: en 2 columnas la suma de alturas izquierda y derecha coincide cada 6 tarjetas.
    const ratios = [4 / 5, 3 / 4, 1, 4 / 5, 3 / 4, 1];
    const ratio = ratios[index % ratios.length];
    const height = sparse ? Math.min(440, width / ratio) : (width / ratio);
    return Math.max(1, Math.ceil((height + rowGap) / (rowSize + rowGap)));
  }

  let galleryLayoutRaf = 0;

  function layoutGalleryMosaic() {
    if (!galleryGrid) return;
    const tiles = Array.from(galleryGrid.querySelectorAll('.gallery-grid-item'));
    const sparse = !galleryHasMore && tiles.length <= 4;
    const levelRow = currentFilter === 'popular' && sparse && tiles.length > 0;
    galleryGrid.classList.toggle('is-sparse', sparse);
    galleryGrid.classList.toggle('is-level-row', levelRow);
    if (!tiles.length) return;

    const computed = getComputedStyle(galleryGrid);
    const rawCols = (computed.gridTemplateColumns || '').trim();
    const parsedCols = rawCols && rawCols !== 'none'
      ? rawCols.split(/\s+/).filter(Boolean).length
      : 0;
    const viewportW = window.innerWidth || document.documentElement.clientWidth || 390;
    const fallbackCols = viewportW <= 600 ? 2 : (viewportW <= 900 ? 3 : 4);
    const columns = Math.max(1, parsedCols || fallbackCols);

    const rowSize = parseFloat(computed.gridAutoRows) || 20;
    const rowGap = parseFloat(computed.rowGap || computed.gap) || 10;
    const colGap = parseFloat(computed.columnGap || computed.gap) || 10;
    let containerWidth = galleryGrid.clientWidth;
    if (containerWidth <= 0) {
      containerWidth = Math.max(280, viewportW - 32);
      if (!galleryLayoutRaf) {
        galleryLayoutRaf = requestAnimationFrame(() => {
          galleryLayoutRaf = 0;
          layoutGalleryMosaic();
        });
      }
    }
    const width = Math.max(100, (containerWidth - (columns - 1) * colGap) / columns);

    // Si hay menos elementos que columnas en la única fila, centrarlos en fila 1.
    if (!galleryHasMore && tiles.length < columns) {
      const offset = Math.floor((columns - tiles.length) / 2);
      tiles.forEach((tile, index) => {
        const span = getGalleryTileSpan(width, levelRow ? 0 : index, sparse, rowSize, rowGap);
        tile.style.gridColumnStart = String(offset + index + 1);
        tile.style.gridRowStart = '1';
        tile.style.gridRowEnd = 'span ' + span;
      });
      return;
    }

    // Colocación equilibrada izquierda-derecha eligiendo siempre la columna más corta.
    const colHeights = new Array(columns).fill(1);
    tiles.forEach((tile, index) => {
      let targetCol = 0;
      for (let c = 1; c < columns; c++) {
        if (colHeights[c] < colHeights[targetCol]) {
          targetCol = c;
        }
      }
      const span = getGalleryTileSpan(width, levelRow ? 0 : index, sparse, rowSize, rowGap);
      tile.style.gridColumnStart = String(targetCol + 1);
      tile.style.gridRowStart = String(colHeights[targetCol]);
      tile.style.gridRowEnd = 'span ' + span;
      colHeights[targetCol] += span;
    });
  }

  if (galleryGrid) {
    let lastMosaicWidth = -1;
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver((entries) => {
        const width = entries[0].contentRect.width;
        if (width > 0 && width !== lastMosaicWidth) {
          lastMosaicWidth = width;
          layoutGalleryMosaic();
        }
      });
      observer.observe(galleryGrid);
    } else {
      window.addEventListener('resize', layoutGalleryMosaic);
    }
    window.addEventListener('load', layoutGalleryMosaic);
  }

  function syncGalleryTileLike(mediaId, hasLiked, likesCount) {
    if (!galleryGrid) return;
    const tile = galleryGrid.querySelector(`.gallery-grid-item[data-media-id="${String(mediaId)}"]`);
    if (!tile) return;
    const likeBtn = tile.querySelector('.gallery-item-like');
    if (!likeBtn) return;
    likeBtn.classList.toggle('liked', Boolean(hasLiked));
    const heart = likeBtn.querySelector('.like-heart');
    const cnt = likeBtn.querySelector('.like-cnt');
    if (heart) heart.textContent = hasLiked ? '♥' : '♡';
    if (cnt) cnt.textContent = String(likesCount);
  }

  function resetGalleryState() {
    allMediaCache = [];
    galleryLoadedItemIds.clear();
    galleryCurrentPage = 0;
    galleryTotal = 0;
    galleryHasMore = false;
    if (galleryGrid) { galleryGrid.innerHTML = ''; galleryGrid.classList.remove('is-sparse', 'is-level-row'); }
    if (galleryEmpty) galleryEmpty.style.display = 'none';
    if (currentLightboxSource === 'gallery') {
      currentLightboxItems = allMediaCache;
    }
  }

  function updateGalleryPaginationUI(shouldObserve = true) {
    if (!galleryGrid) return;
    ensureGalleryPaginationElements();

    const hasItems = allMediaCache.length > 0;
    const showFooter = hasItems && (galleryHasMore || galleryIsLoading);
    const showSpinner = hasItems && galleryIsLoading;
    const showButton = hasItems && galleryHasMore && !galleryIsLoading;

    if (galleryPaginationFooter) {
      galleryPaginationFooter.style.display = showFooter ? 'flex' : 'none';
    }
    if (galleryLoadMoreIndicator) {
      galleryLoadMoreIndicator.style.display = showSpinner ? 'inline-flex' : 'none';
    }
    if (btnLoadMoreGallery) {
      btnLoadMoreGallery.style.display = showButton ? 'inline-flex' : 'none';
      btnLoadMoreGallery.disabled = galleryIsLoading;
    }

    if (galleryObserver && gallerySentinel) {
      if (shouldObserve && galleryHasMore && !galleryIsLoading) {
        galleryObserver.observe(gallerySentinel);
      } else {
        galleryObserver.unobserve(gallerySentinel);
      }
    }
  }

  async function fetchGalleryPage(page = 1, options = {}) {
    if (!galleryGrid) return false;
    ensureGalleryPaginationElements();

    const reset = Boolean(options.reset);
    const silent = Boolean(options.silent);

    if (!reset) {
      if (galleryIsLoading) {
        return galleryActiveLoadPromise || false;
      }
      if (!galleryHasMore) return false;
    }

    const reqVersion = reset ? ++galleryRequestVersion : galleryRequestVersion;
    const token = currentGuest ? currentGuest.token : (localStorage.getItem('mr_guest_token') || '');

    if (reset) {
      resetGalleryState();
      galleryLastGuestToken = token;
      if (!silent && galleryLoadingState) {
        galleryLoadingState.style.display = 'flex';
      }
    }

    galleryIsLoading = true;
    updateGalleryPaginationUI(false);

    const loadPromise = (async () => {
      let loadedOk = false;
      try {
        const params = new URLSearchParams({
          filter: currentFilter,
          page: String(page),
          limit: String(GALLERY_PAGE_SIZE)
        });
        const res = await fetch(`/api/media?${params.toString()}`, {
          headers: token ? { 'X-Guest-Token': token } : {}
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        syncUploadDeadlineFromApi(data);

        // Ignorar respuestas obsoletas si el usuario cambió de pestaña o refrescó
        if (reqVersion !== galleryRequestVersion) {
          return false;
        }

        if (data.success && Array.isArray(data.items)) {
          const uniqueNewItems = [];
          data.items.forEach((item) => {
            const idKey = Number(item.id);
            if (!galleryLoadedItemIds.has(idKey)) {
              galleryLoadedItemIds.add(idKey);
              allMediaCache.push(item);
              uniqueNewItems.push(item);
            }
          });

          galleryCurrentPage = Number(data.page || page);
          galleryTotal = Number(data.total !== undefined ? data.total : allMediaCache.length);
          galleryHasMore = Boolean(data.has_more);

          if (galleryLoadingState) galleryLoadingState.style.display = 'none';

          if (uniqueNewItems.length > 0) {
            if (galleryEmpty) galleryEmpty.style.display = 'none';
            appendGalleryItems(uniqueNewItems);
          } else if (allMediaCache.length === 0) {
            if (galleryEmpty) galleryEmpty.style.display = 'flex';
          }

          if (currentLightboxSource === 'gallery') {
            currentLightboxItems = allMediaCache;
            syncOpenLightboxChrome();
          }

          if (currentGuest) {
            if (data.guest_item_count !== undefined) currentGuest.item_count = data.guest_item_count;
            if (data.guest_video_count !== undefined) currentGuest.video_count = data.guest_video_count;
            updateQuotaUI();
          }

          loadedOk = true;
        }
      } catch (e) {
        if (reqVersion === galleryRequestVersion) {
          if (galleryLoadingState) galleryLoadingState.style.display = 'none';
          if (reset && allMediaCache.length === 0 && galleryEmpty) {
            galleryEmpty.style.display = 'flex';
          } else if (!reset) {
            showToast('No se pudieron cargar más recuerdos. Toca "Cargar más recuerdos" para reintentar.', 'error', 'Error de conexión');
          }
        }
      } finally {
        if (reqVersion === galleryRequestVersion) {
          galleryIsLoading = false;
          galleryActiveLoadPromise = null;
          updateGalleryPaginationUI(loadedOk);

          // Re-evaluar intersección tras renderizar (útil en pantallas muy altas)
          if (loadedOk && galleryHasMore && galleryObserver && gallerySentinel) {
            requestAnimationFrame(() => {
              if (reqVersion === galleryRequestVersion && galleryHasMore && !galleryIsLoading && galleryObserver && gallerySentinel) {
                galleryObserver.unobserve(gallerySentinel);
                galleryObserver.observe(gallerySentinel);
              }
            });
          }
        }
      }
      return loadedOk;
    })();

    galleryActiveLoadPromise = loadPromise;
    return loadPromise;
  }

  function loadGallery(silent = false) {
    return fetchGalleryPage(1, { reset: true, silent });
  }

  function loadNextGalleryPage() {
    if (!galleryHasMore || galleryIsLoading) return Promise.resolve(false);
    return fetchGalleryPage(galleryCurrentPage + 1, { reset: false, silent: true });
  }

  function initGalleryInfiniteScroll() {
    if (!galleryGrid) return;
    ensureGalleryPaginationElements();

    if (btnLoadMoreGallery) {
      btnLoadMoreGallery.addEventListener('click', () => {
        loadNextGalleryPage();
      });
    }

    if ('IntersectionObserver' in window && gallerySentinel) {
      galleryObserver = new IntersectionObserver(
        (entries) => {
          for (let i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting && galleryHasMore && !galleryIsLoading) {
              loadNextGalleryPage();
              break;
            }
          }
        },
        {
          root: null,
          rootMargin: '250px 0px',
          threshold: 0.01
        }
      );
    }
  }

  galleryTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const nextFilter = tab.dataset.filter || 'all';
      if (nextFilter === currentFilter) return;
      galleryTabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      currentFilter = nextFilter;
      loadGallery(false);
    });
  });

  if (btnRefreshGallery) {
    btnRefreshGallery.addEventListener('click', () => {
      btnRefreshGallery.querySelector('svg')?.animate(
        [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
        { duration: 550, iterations: 1 }
      );
      loadGallery(false);
    });
  }

  async function toggleLike(mediaId, btnElement) {
    const target = allMediaCache.find((i) => Number(i.id) === Number(mediaId)) ||
                   myMediaCache.find((i) => Number(i.id) === Number(mediaId));
    let newHasLiked = true;
    let newCount = 1;

    if (target) {
      target.has_liked = !target.has_liked;
      target.likes_count = target.has_liked
        ? Number(target.likes_count) + 1
        : Math.max(0, Number(target.likes_count) - 1);
      newHasLiked = target.has_liked;
      newCount = target.likes_count;
    }

    if (btnElement) {
      btnElement.classList.toggle('liked', newHasLiked);
      const heart = btnElement.querySelector('.like-heart, .lb-heart');
      const cnt = btnElement.querySelector('.like-cnt') || lightboxLikeCount;
      if (heart && !heart.querySelector('svg')) heart.textContent = newHasLiked ? '♥' : '♡';
      if (cnt) cnt.textContent = newCount;
    }

    // Actualizar solo el mosaico afectado sin re-renderizar toda la cuadrícula
    if (galleryGrid) {
      syncGalleryTileLike(mediaId, newHasLiked, newCount);
    }

    try {
      const token = currentGuest ? currentGuest.token : (localStorage.getItem('mr_guest_token') || '');
      const res = await fetch('/api/like', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': token
        },
        body: JSON.stringify({ media_id: mediaId })
      });
      const data = await res.json();
      if (data.success && target) {
        target.has_liked = data.has_liked;
        target.likes_count = data.likes_count;
        if (galleryGrid) {
          if (currentFilter === 'popular' && !data.has_liked && !(lightbox && lightbox.classList.contains('active'))) {
            const galleryIdx = allMediaCache.findIndex((i) => Number(i.id) === Number(mediaId));
            if (galleryIdx >= 0) {
              allMediaCache.splice(galleryIdx, 1);
              galleryLoadedItemIds.delete(Number(mediaId));
              galleryTotal = Math.max(0, galleryTotal - 1);
            }
            const tileToRemove = galleryGrid.querySelector(`.gallery-grid-item[data-media-id="${String(mediaId)}"]`);
            if (tileToRemove) tileToRemove.remove();
            layoutGalleryMosaic();
            if (allMediaCache.length === 0) {
              if (galleryHasMore) {
                loadNextGalleryPage();
              } else {
                if (galleryEmpty) galleryEmpty.style.display = 'flex';
                updateGalleryPaginationUI(false);
              }
            }
          } else {
            syncGalleryTileLike(mediaId, data.has_liked, data.likes_count);
          }
        }
        const activeLightboxItem = currentLightboxItems[currentLightboxIndex];
        if (lightbox && lightbox.classList.contains('active') && activeLightboxItem && Number(activeLightboxItem.id) === Number(mediaId)) {
          if (lightboxLikeBtn) lightboxLikeBtn.classList.toggle('liked', Boolean(data.has_liked));
          if (lightboxLikeCount) lightboxLikeCount.textContent = String(data.likes_count);
        }
      }
    } catch (e) {}
  }

  async function deleteMyMedia(mediaId) {
    const confirmed = await showConfirmDialog({
      title: '¿Eliminar recuerdo?',
      message: 'Este recuerdo se quitará permanentemente del álbum de la boda.',
      confirmText: 'Sí, eliminar',
      cancelText: 'Conservar',
      variant: 'danger'
    });
    if (!confirmed) return;

    const targetItem = allMediaCache.find((i) => Number(i.id) === Number(mediaId)) ||
                       myMediaCache.find((i) => Number(i.id) === Number(mediaId));
    const wasVideo = Boolean(targetItem && targetItem.media_type === 'video');

    const galleryIdx = allMediaCache.findIndex((i) => Number(i.id) === Number(mediaId));
    if (galleryIdx >= 0) {
      allMediaCache.splice(galleryIdx, 1);
      galleryLoadedItemIds.delete(Number(mediaId));
      galleryTotal = Math.max(0, galleryTotal - 1);
    }
    myMediaCache = myMediaCache.filter((i) => Number(i.id) !== Number(mediaId));

    // Eliminar solo el nodo afectado sin re-renderizar toda la cuadrícula
    if (galleryGrid) {
      const tileToRemove = galleryGrid.querySelector(`.gallery-grid-item[data-media-id="${String(mediaId)}"]`);
      if (tileToRemove) tileToRemove.remove();
      layoutGalleryMosaic();

      if (allMediaCache.length === 0) {
        if (galleryHasMore) {
          loadNextGalleryPage();
        } else {
          if (galleryEmpty) galleryEmpty.style.display = 'flex';
          updateGalleryPaginationUI(false);
        }
      }
      if (currentLightboxSource === 'gallery') {
        currentLightboxItems = allMediaCache;
        syncOpenLightboxChrome();
      }
    }
    if (myUploadsGrid) renderMyUploads(myMediaCache);

    try {
      const token = currentGuest ? currentGuest.token : (localStorage.getItem('mr_guest_token') || '');
      const res = await fetch('/api/media/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Guest-Token': token
        },
        body: JSON.stringify({ id: mediaId })
      });
      const data = await res.json();
      if (data.success) {
        showToast('Recuerdo eliminado del álbum.', 'info', 'Recuerdo eliminado');
        if (currentGuest) {
          currentGuest.item_count = data.guest_item_count !== undefined
            ? data.guest_item_count
            : Math.max(0, getUploadedCount() - 1);
          currentGuest.video_count = data.guest_video_count !== undefined
            ? data.guest_video_count
            : Math.max(0, getUploadedVideoCount() - (wasVideo ? 1 : 0));
          reconcileStandbySelectionWithQuota();
          updateQuotaUI();
          if (standbyGrid) renderStandbyGrid();
        }
        if (myUploadsGrid) loadMyUploads();
      } else {
        showToast(data.error || 'No se pudo eliminar.', 'error', 'Error al eliminar');
        if (galleryGrid) loadGallery(false);
        if (myUploadsGrid) loadMyUploads();
      }
    } catch (e) {
      showToast('Error de conexión.', 'error', 'Sin conexión');
    }
  }

  // =====================================================================
  // 12. LIGHTBOX ESTILO INSTAGRAM CON SWIPE TÁCTIL, DOBLE TOQUE Y TECLADO
  // =====================================================================
  function getAuthorInitials(name) {
    const clean = String(name || 'Invitado').trim();
    if (!clean) return 'IN';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  function triggerLightboxHeartBurst() {
    if (!lightboxHeartBurst) return;
    lightboxHeartBurst.classList.remove('is-bursting');
    void lightboxHeartBurst.offsetWidth;
    lightboxHeartBurst.classList.add('is-bursting');
  }

  function resetLightboxVideoElement() {
    if (!lightboxVideo) return;
    lightboxVideo.pause();
    lightboxVideo.preload = 'none';
    lightboxVideo.poster = '';
    lightboxVideo.removeAttribute('src');
    lightboxVideo.load();
  }

  function syncOpenLightboxChrome() {
    if (!lightbox || !lightbox.classList.contains('active')) return;
    const totalLoaded = currentLightboxItems.length;
    if (totalLoaded === 0) return;

    if (currentLightboxIndex >= totalLoaded) {
      currentLightboxIndex = totalLoaded - 1;
    }

    const canNavigate = totalLoaded > 1 || (currentLightboxSource === 'gallery' && galleryHasMore);
    if (lightboxCounter) {
      lightboxCounter.textContent = `${currentLightboxIndex + 1} / ${totalLoaded}`;
      lightboxCounter.style.display = canNavigate ? 'inline-flex' : 'none';
    }
    if (lightboxPrev) lightboxPrev.style.display = canNavigate ? 'flex' : 'none';
    if (lightboxNext) lightboxNext.style.display = canNavigate ? 'flex' : 'none';
  }

  function openLightboxAtIndex(index, itemsList, source = null) {
    if (!lightbox || !itemsList || itemsList.length === 0) return;
    currentLightboxItems = itemsList;
    if (source !== null) {
      currentLightboxSource = source;
    } else if (itemsList === allMediaCache) {
      currentLightboxSource = 'gallery';
    } else if (itemsList === myMediaCache) {
      currentLightboxSource = 'myUploads';
    }

    if (index < 0) index = itemsList.length - 1;
    if (index >= itemsList.length) index = 0;
    currentLightboxIndex = index;

    const item = currentLightboxItems[currentLightboxIndex];
    if (!item) return;

    const isStandby = currentLightboxSource === 'standby';
    const isVideo = isStandby ? item.type === 'video' : item.media_type === 'video';
    const mediaUrl = isStandby
      ? (item.fullUrl || (item.fullUrl = URL.createObjectURL(item.file)))
      : item.url;
    const posterUrl = isStandby ? (item.thumbUrl || '') : (item.thumb_url || '');

    if (isVideo) {
      if (lightboxImg) {
        lightboxImg.style.display = 'none';
        lightboxImg.removeAttribute('src');
      }
      if (lightboxVideo) {
        lightboxVideo.pause();
        lightboxVideo.preload = isStandby ? 'metadata' : 'none';
        lightboxVideo.poster = posterUrl;
        lightboxVideo.src = mediaUrl;
        lightboxVideo.style.display = 'block';
      }
    } else {
      resetLightboxVideoElement();
      if (lightboxVideo) lightboxVideo.style.display = 'none';
      if (lightboxImg) {
        lightboxImg.style.display = 'block';
        lightboxImg.src = mediaUrl;
      }
    }

    if (isStandby) {
      if (lightboxAvatar) lightboxAvatar.innerHTML = '<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/></svg>';
      if (lightboxAuthor) {
        lightboxAuthor.textContent = item.selected ? 'Seleccionado para publicar' : 'En espera (sin publicar)';
      }
      if (lightboxTime) lightboxTime.textContent = 'Guardado en tu dispositivo';
      if (lightboxLikeBtn) lightboxLikeBtn.style.display = 'none';
      if (lightboxLikesWrap) lightboxLikesWrap.style.display = 'none';
      if (lightboxStandbySelectBtn) {
        lightboxStandbySelectBtn.style.display = 'inline-flex';
        lightboxStandbySelectBtn.classList.toggle('is-selected', Boolean(item.selected));
      }
      if (lightboxStandbySelectLabel) {
        lightboxStandbySelectLabel.textContent = item.selected ? 'Seleccionado' : 'Seleccionar para publicar';
      }
      if (lightboxDeleteBtn) lightboxDeleteBtn.style.display = 'inline-flex';
    } else {
      const authorName = item.guest_name || 'Invitado';
      if (lightboxAvatar) lightboxAvatar.textContent = getAuthorInitials(authorName);
      if (lightboxAuthor) lightboxAuthor.textContent = authorName;
      if (lightboxTime) lightboxTime.textContent = formatTimeAgo(item.created_at);
      if (lightboxLikeCount) lightboxLikeCount.textContent = item.likes_count || 0;
      if (lightboxLikesLabel) lightboxLikesLabel.textContent = 'me gusta';
      if (lightboxLikeBtn) {
        lightboxLikeBtn.style.display = 'inline-flex';
        lightboxLikeBtn.classList.toggle('liked', Boolean(item.has_liked));
      }
      if (lightboxLikesWrap) lightboxLikesWrap.style.display = 'flex';
      if (lightboxStandbySelectBtn) lightboxStandbySelectBtn.style.display = 'none';
      if (lightboxDeleteBtn) {
        const isOwner = item.is_owner || (currentGuest && Number(item.guest_id) === Number(currentGuest.id));
        lightboxDeleteBtn.style.display = isOwner ? 'inline-flex' : 'none';
      }
    }

    if (lightboxDownloadBtn) {
      lightboxDownloadBtn.href = mediaUrl;
      const fallbackName = isVideo ? 'recuerdo_boda.mp4' : 'recuerdo_boda.jpg';
      const downloadName = isStandby ? (item.name || fallbackName) : (item.original_name || fallbackName);
      lightboxDownloadBtn.setAttribute('download', downloadName);
      lightboxDownloadBtn.dataset.downloadUrl = mediaUrl;
      lightboxDownloadBtn.dataset.downloadName = downloadName;
      lightboxDownloadBtn.dataset.mediaType = isVideo ? 'video' : 'image';
      if (!isStandby && !isVideo && window.BodaMediaDownload) {
        window.BodaMediaDownload.prefetchMedia({
          url: mediaUrl,
          fileName: downloadName,
          mediaType: 'image',
        });
      }
    }

    lightbox.classList.add('active');
    syncOpenLightboxChrome();
    document.body.style.overflow = 'hidden';
    updateLandscapeAllowance();
  }

  async function navigateLightbox(step) {
    if (!lightbox || !lightbox.classList.contains('active')) return;
    if (!currentLightboxItems || currentLightboxItems.length === 0) return;

    const nextIndex = currentLightboxIndex + step;
    if (
      step > 0 &&
      nextIndex >= currentLightboxItems.length &&
      currentLightboxSource === 'gallery' &&
      galleryHasMore
    ) {
      const prevLength = currentLightboxItems.length;
      await loadNextGalleryPage();
      currentLightboxItems = allMediaCache;
      if (currentLightboxItems.length > prevLength) {
        openLightboxAtIndex(prevLength, currentLightboxItems, 'gallery');
        return;
      }
    }

    openLightboxAtIndex(nextIndex, currentLightboxItems, currentLightboxSource);
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.remove('active');
    currentLightboxSource = null;
    document.body.style.overflow = '';
    resetLightboxVideoElement();
    if (lightboxVideo) lightboxVideo.style.display = 'none';
    if (lightboxImg) lightboxImg.removeAttribute('src');
    updateLandscapeAllowance();
  }

  if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
  if (lightboxPrev) lightboxPrev.addEventListener('click', () => navigateLightbox(-1));
  if (lightboxNext) lightboxNext.addEventListener('click', () => navigateLightbox(1));

  if (lightboxLikeBtn) {
    lightboxLikeBtn.addEventListener('click', () => {
      if (currentLightboxSource === 'standby') return;
      const item = currentLightboxItems[currentLightboxIndex];
      if (item) toggleLike(item.id, lightboxLikeBtn);
    });
  }
  if (lightboxStandbySelectBtn) {
    lightboxStandbySelectBtn.addEventListener('click', () => {
      if (currentLightboxSource !== 'standby') return;
      const item = currentLightboxItems[currentLightboxIndex];
      if (!item) return;
      toggleStandbySelection(item.id);
      lightboxStandbySelectBtn.classList.toggle('is-selected', Boolean(item.selected));
      if (lightboxStandbySelectLabel) {
        lightboxStandbySelectLabel.textContent = item.selected ? 'Seleccionado' : 'Seleccionar para publicar';
      }
      if (lightboxAuthor) {
        lightboxAuthor.textContent = item.selected ? 'Seleccionado para publicar' : 'En espera (sin publicar)';
      }
    });
  }
  if (lightboxDeleteBtn) {
    lightboxDeleteBtn.addEventListener('click', async () => {
      const item = currentLightboxItems[currentLightboxIndex];
      if (!item) return;
      const source = currentLightboxSource;
      closeLightbox();
      if (source === 'standby') {
        await deleteStandbyItem(item.id);
      } else {
        deleteMyMedia(item.id);
      }
    });
  }

  // Guardar foto o video en las Fotos / Galería del dispositivo (iOS Share Sheet + Android JPEG/MP4)
  if (lightboxDownloadBtn) {
    lightboxDownloadBtn.addEventListener('click', async (e) => {
      const url = lightboxDownloadBtn.dataset.downloadUrl || lightboxDownloadBtn.href;
      const fileName = lightboxDownloadBtn.dataset.downloadName || 'recuerdo_boda';
      const mediaType = lightboxDownloadBtn.dataset.mediaType || '';
      if (!url || url === '#') return;

      e.preventDefault();
      if (lightboxDownloadBtn.dataset.downloading === '1') return;

      const currentItem = currentLightboxItems[currentLightboxIndex];
      const sourceBlob = currentLightboxSource === 'standby' && currentItem && currentItem.file
        ? currentItem.file
        : null;

      lightboxDownloadBtn.dataset.downloading = '1';
      lightboxDownloadBtn.classList.add('is-downloading');
      lightboxDownloadBtn.setAttribute('aria-busy', 'true');

      try {
        if (window.BodaMediaDownload) {
          const result = await window.BodaMediaDownload.saveMediaToDevice({
            url,
            fileName,
            mediaType,
            sourceBlob,
            onSlowFetch: ({ isVideo }) => {
              showToast(
                isVideo
                  ? 'Preparando el video para guardarlo en tus Fotos...'
                  : 'Preparando la foto para guardarla en tus Fotos...',
                'info',
                'Preparando descarga'
              );
            },
          });

          if (result.status === 'needs-retry') {
            showToast(result.message, 'info', 'Listo para guardar en Fotos');
          } else if (result.status === 'downloaded') {
            if (result.platform === 'ios') {
              showToast(
                result.isVideo
                  ? 'Descarga iniciada. Usa Compartir → «Guardar video» para pasarlo a Fotos.'
                  : 'Si no aparece en Fotos, mantén presionada la imagen y elige «Guardar en Fotos».',
                'info',
                'Guardar en Fotos'
              );
            } else if (result.platform === 'android') {
              showToast(
                result.isVideo
                  ? 'Video guardado en la galería / descargas de tu dispositivo.'
                  : 'Foto guardada en la galería / descargas de tu dispositivo.',
                'success',
                'Guardado en tus fotos'
              );
            }
          } else if (result.status === 'opened') {
            showToast(
              'Se abrió el recuerdo en otra pestaña para guardarlo en tu dispositivo.',
              'info',
              'Guardar recuerdo'
            );
          }
          return;
        }

        // Respaldo si el módulo compartido no cargó
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
      } catch (err) {
        window.open(url, '_blank', 'noopener');
      } finally {
        delete lightboxDownloadBtn.dataset.downloading;
        lightboxDownloadBtn.classList.remove('is-downloading');
        lightboxDownloadBtn.removeAttribute('aria-busy');
      }
    });
  }

  // Doble toque / doble clic en foto para dar Me Gusta estilo Instagram
  if (lightboxImg) {
    let lastTapAt = 0;
    const handleDoubleLike = () => {
      if (currentLightboxSource === 'standby') return;
      const item = currentLightboxItems[currentLightboxIndex];
      if (!item) return;
      triggerLightboxHeartBurst();
      if (!item.has_liked) {
        toggleLike(item.id, lightboxLikeBtn);
      }
    };
    lightboxImg.addEventListener('dblclick', handleDoubleLike);
    lightboxImg.addEventListener('touchend', (e) => {
      const now = Date.now();
      if (now - lastTapAt < 280 && e.changedTouches && e.changedTouches.length === 1) {
        e.preventDefault();
        handleDoubleLike();
        lastTapAt = 0;
      } else {
        lastTapAt = now;
      }
    }, { passive: false });
  }

  if (lightbox) {
    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox || e.target === lightboxMediaContainer) closeLightbox();
    });

    let touchStartX = 0;
    lightbox.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });
    lightbox.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].screenX - touchStartX;
      const canNav = currentLightboxItems.length > 1 || (currentLightboxSource === 'gallery' && galleryHasMore);
      if (Math.abs(dx) > 50 && canNav) {
        if (dx > 0) navigateLightbox(-1);
        else navigateLightbox(1);
      }
    }, { passive: true });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (liveCameraModal && liveCameraModal.classList.contains('is-open')) {
        if (mediaRecorder && mediaRecorder.state === 'recording') {
          stopRecording(false);
        }
        if (capturedQueue.length > 0 || pendingCaptureSaves.size > 0 || getSessionReviewItems().length > 0) {
          finishCameraSessionToReview();
        } else {
          closeLiveCamera();
        }
        return;
      }
      if (captureReviewModal && captureReviewModal.classList.contains('is-open')) {
        closeCaptureReview();
      }
      closeLightbox();
      closeMobileDrawer();
      closeGuestModal();
      closeSignatureModal();
    }
    if (lightbox && lightbox.classList.contains('active')) {
      if (e.key === 'ArrowLeft') navigateLightbox(-1);
      if (e.key === 'ArrowRight') navigateLightbox(1);
      return;
    }
    if (bookFlipStage && !bookFlipStage.hidden && !(bookSigModal && bookSigModal.classList.contains('is-open'))) {
      if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight') triggerBookFlip('next');
      if (e.key === 'ArrowLeft') triggerBookFlip('prev');
    }
  });

  // =====================================================================
  // 13. LIBRO DE FIRMAS FÍSICO 3D (StPageFlip CON TAPAS DURAS Y HOJAS)
  // =====================================================================
  const weddingBookStage = document.getElementById('weddingBookStage');
  const bookWriteParking = document.getElementById('bookWriteParking');
  let currentBookIndex = 0; // 0 = Portada cerrada

  function resolveSignatureFont(entry) {
    const raw = entry && typeof entry.font_family === 'string' ? entry.font_family.trim() : '';
    if (SIGNATURE_FONTS.includes(raw)) return raw;
    const seed = Math.abs(Number(entry && entry.id ? entry.id : 0));
    return SIGNATURE_FONTS[seed % SIGNATURE_FONTS.length];
  }

  function isWideBook() { return window.innerWidth >= 1000; }

  function isInteractiveBookTarget(target) {
    return Boolean(
      target &&
      target.closest &&
      target.closest('input, textarea, select, button, a, label, [contenteditable="true"], [data-book-action], [data-book-dir], .book-paper-corner-btn')
    );
  }

  function computeBookPageSize() {
    return 5;
  }

  function computeLineClamp(pageSize) {
    const stageH = bookFlipStage ? bookFlipStage.clientHeight : (window.innerHeight - 240);
    const usableH = Math.max(220, stageH - 78);
    const slotH = usableH / pageSize;
    return slotH >= 132 ? 3 : 2;
  }

  function getTotalBookPages() {
    return Math.max(1, Math.ceil(guestbookEntries.length / currentBookPageSize));
  }

  function getBookMap(spread = isWideBook()) {
    const sigPages = getTotalBookPages();
    const frontCoverIndex = 0;
    const insideFrontIndex = spread ? 1 : -1;
    const writeIndex = spread ? 2 : 1;
    const firstSigIndex = spread ? 3 : 2;
    const lastSigIndex = firstSigIndex + sigPages - 1;
    // En escritorio/tableta apaisada, mantener siempre una hoja de pasta trasera (insideBack + backCover) de 2 caras "hard"
    const guardIndex = spread && (sigPages % 2 === 0) ? lastSigIndex + 1 : -1;
    const insideBackIndex = spread ? (guardIndex >= 0 ? guardIndex + 1 : lastSigIndex + 1) : -1;
    const backCoverIndex = spread ? insideBackIndex + 1 : lastSigIndex + 1;
    return {
      spread,
      sigPages,
      frontCoverIndex,
      insideFrontIndex,
      writeIndex,
      firstSigIndex,
      lastSigIndex,
      guardIndex,
      insideBackIndex,
      backCoverIndex,
      totalNodes: backCoverIndex + 1
    };
  }

  function syncBookLayout(forcedState = null) {
    const map = getBookMap(isWideBook());
    const idx = Math.min(Math.max(0, currentBookIndex), map.backCoverIndex);
    currentBookIndex = idx;
    const state = forcedState || (idx === 0 ? 'front' : (idx >= map.backCoverIndex ? 'back' : 'open'));

    if (weddingBookStage) {
      weddingBookStage.dataset.bookState = state;
      weddingBookStage.dataset.spread = map.spread ? 'true' : 'false';
    }
    const sheet = document.getElementById('weddingBookSheet');
    if (sheet) {
      sheet.classList.toggle('is-open', state === 'open');
      sheet.dataset.mode = state === 'front' ? 'closed' : (state === 'back' ? 'back-cover' : (idx <= map.writeIndex ? 'write' : 'read'));
    }
    document.body.classList.toggle('has-open-book', state === 'open');
  }

  function buildFrontCoverHtml() {
    const total = guestbookEntries.length;
    return `
      <div class="book-hardcover book-hardcover--front">
        <div class="book-hardcover-spine" aria-hidden="true"></div>
        <div class="book-hardcover-ribbon" aria-hidden="true"></div>
        <div class="book-front-cover-sheet">
          <header class="book-sheet-header book-front-cover-header">
            <img class="book-cover-monogram" src="/assets/img/l-m&amp;r.svg?v=2" alt="Michelle y Ren&#233;" width="1371" height="1313" fetchpriority="high" decoding="sync">
            <h1 class="book-eyebrow">Libro de Honor</h1>
            <div class="book-mode-bar">
              <button type="button" class="book-mode-btn" data-book-action="open-write">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                <span>Escribir Firma</span>
              </button>
              <button type="button" class="book-mode-btn" data-book-action="open-read">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
                <span>Ver Firmas</span>
                <span class="book-count-pill">${total}</span>
              </button>
            </div>
          </header>
        </div>
      </div>
    `;
  }

  function buildInsideFrontCoverHtml() {
    return `
      <div class="book-hardcover book-hardcover--inside-front">
        <div class="book-inside-frame">
          <div class="book-ornament book-cover-ornament" aria-hidden="true">
            <span></span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
            <span></span>
          </div>
          <p class="book-inside-eyebrow">Para nuestros invitados</p>
          <p class="book-inside-quote">
            “Cada palabra que nos dejen hoy será un recuerdo que volveremos a leer toda la vida.”
          </p>
          <span class="book-inside-divider" aria-hidden="true"></span>
          <p class="book-inside-sign">Con todo nuestro cariño,<br><strong>Michelle &amp; René</strong></p>
        </div>
        <div class="book-paper-footer book-inside-footer">
          <button type="button" class="book-paper-corner-btn book-corner-prev" data-book-dir="prev" aria-label="Cerrar portada">
            <svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m6-6-6 6 6 6"/></svg>
          </button>
          <span class="book-paper-swipe-hint">Cerrar libro</span>
          <span class="book-paper-corner-btn is-hidden" aria-hidden="true"></span>
        </div>
      </div>
    `;
  }

  function buildInsideBackCoverHtml() {
    return `
      <div class="book-hardcover book-hardcover--inside-back">
        <div class="book-inside-frame">
          <span class="book-inside-botanical" aria-hidden="true"></span>
          <p class="book-inside-quote book-inside-quote--subtle">
            Gracias por celebrar el amor junto a nosotros.
          </p>
        </div>
        <div class="book-paper-footer book-inside-footer">
          <span class="book-paper-corner-btn is-hidden" aria-hidden="true"></span>
          <span class="book-paper-swipe-hint">Desliza para cerrar el libro</span>
          <button type="button" class="book-paper-corner-btn book-corner-next" data-book-dir="next" aria-label="Cerrar libro y ver contraportada">
            <svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function buildBackCoverHtml() {
    return `
      <div class="book-hardcover book-hardcover--back">
        <div class="book-hardcover-spine book-hardcover-spine--right" aria-hidden="true"></div>
        <div class="book-hardcover-frame book-hardcover-frame--back">
          <div class="book-back-cover-top">
            <span class="book-back-cover-eyebrow">Gracias por ser parte de nuestra historia</span>
          </div>

          <div class="book-back-cover-center">
            <div class="book-back-cover-ornament" aria-hidden="true">
              <span></span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
              <span></span>
            </div>

            <p class="book-back-cover-quote">
              &#171;Cada palabra escrita en estas p&#225;ginas es un tesoro que guardaremos por siempre en nuestro coraz&#243;n. Gracias por acompa&#241;arnos, celebrar nuestro amor y llenar este d&#237;a de alegr&#237;a y bendiciones.&#187;
            </p>

            <span class="book-back-cover-divider" aria-hidden="true"></span>

            <div class="book-back-cover-closing">
              <span class="book-back-cover-love">Con todo nuestro amor</span>
              <span class="book-back-cover-sign">Michelle &amp; Ren&#233;</span>
            </div>
          </div>

          <div class="book-back-cover-bottom">
            <div class="book-back-cover-footer">
              <img class="book-back-cover-monogram" src="/assets/img/l-m&amp;r.svg?v=2" alt="Monograma Michelle y Ren&#233;" width="1371" height="1313" decoding="async">
              <span class="book-back-cover-date">19 &#183; XII &#183; 2026</span>
            </div>

            <div class="book-back-cover-actions">
              <button type="button" class="book-back-cover-btn" data-book-dir="prev" aria-label="Regresar a la p&#225;gina anterior">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m6-6-6 6 6 6"/></svg>
                <span>P&#225;gina anterior</span>
              </button>
              <button type="button" class="book-back-cover-btn book-back-cover-btn--primary" data-book-action="open-front" aria-label="Ir a la portada del libro">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>
                <span>Ir a la portada</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function getBookPageSwipeHint(pageNum, totalPages, spread) {
    const isLast = pageNum >= totalPages;
    if (isLast && !spread) {
      return 'Última hoja · Desliza a la izquierda para cerrar el libro';
    }
    if (pageNum <= 1) {
      return 'Desliza la hoja para seguir leyendo';
    }
    return 'Desliza para hojear el libro';
  }

  function buildBookPageFooterHtml(pageNum, totalPages, spread) {
    const hintText = getBookPageSwipeHint(pageNum, totalPages, spread);
    const isLast = pageNum >= totalPages && !spread;
    const nextLabel = isLast ? 'Cerrar libro y ver contraportada' : 'Hoja siguiente';

    return `
      <div class="book-paper-footer">
        <button
          type="button"
          class="book-paper-corner-btn book-corner-prev"
          data-book-dir="prev"
          aria-label="Hoja anterior"
        ><svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H4m6-6-6 6 6 6"/></svg></button>
        <span class="book-paper-swipe-hint">${escapeHtml(hintText)}</span>
        <button type="button" class="book-paper-corner-btn book-mode-switch" data-book-action="open-write" aria-label="Ir a escribir firma">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
          <span class="book-mode-tooltip" aria-hidden="true">Escribir firma</span>
        </button>
        <button
          type="button"
          class="book-paper-corner-btn book-corner-next"
          data-book-dir="next"
          aria-label="${nextLabel}"
        ><svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16m-6-6 6 6-6 6"/></svg></button>
      </div>
    `;
  }

  function buildBookPaperHtml(pageNum, spread) {
    const side = pageNum % 2 ? 'left' : 'right';
    return '<div class="book-paper-page" data-book-side="' + side + '">' + buildBookPageHtml(pageNum, spread) + '</div>';
  }

  function buildBookPageHtml(pageNum, spread) {
    const total = guestbookEntries.length;
    const totalPages = getTotalBookPages();

    if (total === 0) {
      return `
        <div class="book-paper-running-head">
          <span>Libro de Honor</span>
          <span>Hoja 1 de 1</span>
        </div>
        <div class="book-paper-empty">
          <p class="book-paper-empty-title">Sé el primero en estrenar este libro</p>
          <p class="book-paper-empty-sub">
            Tus palabras quedarán escritas con tinta y cariño en el recuerdo de Michelle &amp; René.
          </p>
        </div>
        ${buildBookPageFooterHtml(1, 1, spread)}
      `;
    }

    const safePage = Math.min(Math.max(1, pageNum), totalPages);
    const start = (safePage - 1) * currentBookPageSize;
    const pageEntries = guestbookEntries.slice(start, start + currentBookPageSize);
    const lineClamp = computeLineClamp(currentBookPageSize);

    const entriesHtml = pageEntries.map((entry) => {
      const fontKey = resolveSignatureFont(entry);
      const authorText = entry.raw_guest_name || entry.guest_name || 'Invitado';
      const rawMsg = (entry.raw_message || entry.message || '').replace(/\r?\n+/g, ' ').trim();

      return `
        <article class="book-signature-entry sig-font-${fontKey} is-clickable${Number(entry.id) === celebratingSignatureId ? ' is-new-signature' : ''}" data-entry-id="${Number(entry.id)}">
          <p class="book-sig-message">${escapeHtml(rawMsg)}</p>
          <div class="book-sig-footer">
            <span class="book-sig-author">— ${escapeHtml(authorText)}</span>
          </div>
        </article>
      `;
    }).join('');

    return `
      <div class="book-paper-running-head">
        <span>Libro de Honor · M &amp; R</span>
        <span>Hoja ${safePage} de ${totalPages}</span>
      </div>
      <div class="book-paper-entries" data-slots="${currentBookPageSize}" style="--page-slots:${currentBookPageSize}; --sig-lines:${lineClamp};">
        ${entriesHtml}
      </div>
      ${buildBookPageFooterHtml(safePage, totalPages, spread)}
    `;
  }

  let signatureRevealCleanup = null;
  let signatureRevealScheduled = false;

  // Medir el texto original conserva las ligaduras y la caligrafia: no se divide en spans.
  function measureSignatureLines(target) {
    const box = target.getBoundingClientRect();
    const node = target.firstChild;
    if (!node || node.nodeType !== 3 || !box.width || !box.height) return [];
    const range = document.createRange();
    const lines = [];
    let offset = 0;
    for (const char of Array.from(node.textContent).slice(0, 800)) {
      range.setStart(node, offset);
      offset += char.length;
      range.setEnd(node, offset);
      const rect = range.getBoundingClientRect();
      if (!rect.width || rect.top >= box.bottom - 1 || rect.bottom <= box.top || rect.left >= box.right) continue;
      let line = lines.find((item) => Math.abs(item.top - rect.top) < 4);
      if (!line) { line = { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }; lines.push(line); }
      line.left = Math.min(line.left, rect.left);
      line.right = Math.min(box.right, Math.max(line.right, rect.right));
      line.bottom = Math.min(box.bottom, Math.max(line.bottom, rect.bottom));
    }
    return lines.map((line) => ({ target, x: Math.max(0, line.left - box.left - 2), y: Math.max(0, line.top - box.top), width: line.right - line.left + 4, height: line.bottom - Math.max(line.top, box.top), left: line.left, top: line.top }));
  }

  function animateNewSignature(entry) {
    if (signatureRevealCleanup) signatureRevealCleanup();
    const targets = Array.from(entry.querySelectorAll('.book-sig-message, .book-sig-author'));
    const lines = targets.flatMap(measureSignatureLines);
    if (!lines.length || !window.CSS || !CSS.supports('mask-image', 'linear-gradient(black, black)')) {
      entry.classList.remove('is-new-signature'); celebratingSignatureId = null; return;
    }
    const box = entry.getBoundingClientRect();
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.classList.add('signature-magic-layer');
    svg.setAttribute('viewBox', '0 0 ' + box.width + ' ' + box.height);
    svg.setAttribute('aria-hidden', 'true');
    const make = (tag, attrs) => {
      const node = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([key,value]) => node.setAttribute(key, value));
      svg.appendChild(node); return node;
    };
    const defs = document.createElementNS(ns, 'defs');
    const gradient = document.createElementNS(ns, 'linearGradient');
    const gradientId = 'signature-trail-' + celebratingSignatureId;
    gradient.setAttribute('id', gradientId); gradient.setAttribute('gradientUnits', 'userSpaceOnUse');
    [[0, '#F4E2B7', 0], [.45, '#F4E2B7', .3], [1, '#FFFDF8', 1]].forEach(([offset, color, opacity]) => {
      const stop = document.createElementNS(ns, 'stop');
      stop.setAttribute('offset', offset); stop.setAttribute('stop-color', color); stop.setAttribute('stop-opacity', opacity); gradient.appendChild(stop);
    });
    defs.appendChild(gradient); svg.appendChild(defs);
    const trail = make('path', {class: 'signature-light-trail', fill: 'url(#' + gradientId + ')'});
    const tip = make('circle', {class: 'signature-light-tip', r: 3.2});
    const particles = Array.from({length: 12}, (_,i) => make('path', {class: 'signature-light-spark', d: i % 3 === 0 ? 'M0 -4 1 -1 4 0 1 1 0 4 -1 1 -4 0 -1 -1Z' : 'M0 -1.4A1.4 1.4 0 1 0 0 1.4A1.4 1.4 0 1 0 0 -1.4'}));
    entry.appendChild(svg);
    targets.forEach((target) => {
      const own = lines.filter((line) => line.target === target);
      target.style.maskImage = own.map(() => 'linear-gradient(black,black)').join(',');
      target.style.webkitMaskImage = target.style.maskImage;
      target.style.maskRepeat = 'no-repeat'; target.style.webkitMaskRepeat = 'no-repeat';
      target.style.maskPosition = own.map((line) => line.x + 'px ' + line.y + 'px').join(',');
      target.style.webkitMaskPosition = target.style.maskPosition;
      target.style.maskSize = own.map((line) => '0px ' + line.height + 'px').join(',');
      target.style.webkitMaskSize = target.style.maskSize;
    });
    entry.classList.add('signature-revealing');
    const totalWidth = lines.reduce((sum,line) => sum + line.width, 0);
    const duration = Math.min(4100, Math.max(2200, totalWidth * 3.9));
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0, started = null, finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true; cancelAnimationFrame(frame);
      targets.forEach((target) => {
        ['mask-image','mask-size','mask-position','mask-repeat','-webkit-mask-image','-webkit-mask-size','-webkit-mask-position','-webkit-mask-repeat'].forEach((property) => target.style.removeProperty(property));
      });
      svg.remove(); entry.classList.remove('is-new-signature','signature-revealing');
      if (signatureRevealCleanup === cleanup) signatureRevealCleanup = null;
    };
    signatureRevealCleanup = cleanup;
    const draw = (time) => {
      if (!entry.isConnected || motion.matches || document.hidden || bookFlipStage.hidden || bookIsFlipping) {
        cleanup(); if (entry.isConnected) celebratingSignatureId = null; return;
      }
      if (started === null) started = time;
      const progress = Math.min(1, (time - started) / duration);
      let remaining = progress * totalWidth;
      let active = lines[0], activeWidth = 0;
      targets.forEach((target) => {
        const sizes = lines.filter((line) => line.target === target).map((line) => {
          const width = Math.min(line.width, Math.max(0, remaining));
          if (remaining >= 0 && remaining <= line.width) { active = line; activeWidth = width; }
          remaining -= line.width;
          return width + 'px ' + line.height + 'px';
        });
        target.style.maskSize = sizes.join(','); target.style.webkitMaskSize = target.style.maskSize;
      });
      const x = active.left - box.left + activeWidth;
      const y = active.top - box.top + active.height * .73;
      const tailX = Math.max(active.left - box.left, x - 44);
      gradient.setAttribute('x1', tailX); gradient.setAttribute('x2', Math.max(tailX + .01, x));
      gradient.setAttribute('y1', y); gradient.setAttribute('y2', y);
      trail.setAttribute('d', 'M' + tailX + ' ' + y + ' Q' + (x - 12) + ' ' + (y - .3) + ' ' + x + ' ' + (y - 1.2) + ' L' + x + ' ' + (y + 1.2) + ' Q' + (x - 12) + ' ' + (y + .3) + ' ' + tailX + ' ' + y + 'Z');
      tip.setAttribute('cx', x); tip.setAttribute('cy', y);
      const fade = progress > .93 ? (1 - progress) / .07 : Math.min(1, progress * 25);
      svg.style.opacity = fade;
      particles.forEach((particle,i) => {
        const phase = ((time - started) / 460 + i / 12) % 1;
        const px = x - phase * (18 + i * 2);
        const py = y + Math.sin(i * 2.4) * phase * (10 + i);
        particle.setAttribute('transform', 'translate(' + px + ' ' + py + ') scale(' + (1 - phase) + ')');
        particle.style.opacity = (1 - phase) * .9;
      });
      if (progress < 1) frame = requestAnimationFrame(draw);
      else { cleanup(); celebratingSignatureId = null; clearTimeout(signatureCelebrationTimer); }
    };
    frame = requestAnimationFrame(draw);
  }

  function scheduleNewSignatureReveal() {
    if (celebratingSignatureId === null || signatureRevealScheduled) return;
    signatureRevealScheduled = true;
    setTimeout(async () => {
      try {
        if (document.fonts) await document.fonts.ready;
        if (celebratingSignatureId === null) return;
        const entry = bookFlipHostWrap.querySelector('.is-new-signature[data-entry-id="' + celebratingSignatureId + '"]');
        if (!entry || entry.classList.contains('signature-revealing')) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          entry.classList.remove('is-new-signature'); celebratingSignatureId = null; return;
        }
        animateNewSignature(entry);
      } catch (error) {
        if (signatureRevealCleanup) signatureRevealCleanup();
        bookFlipHostWrap.querySelectorAll('.is-new-signature').forEach((entry) => entry.classList.remove('is-new-signature'));
        celebratingSignatureId = null;
        console.warn('No se pudo animar la nueva firma:', error);
      } finally { signatureRevealScheduled = false; }
    }, 750);
  }

  if (bookFlipHostWrap) {
    new MutationObserver(scheduleNewSignatureReveal).observe(bookFlipHostWrap, {childList: true, subtree: true});
  }

  function openSignatureModal(entryId) {
    if (!bookSigModal || !bookSigModalBody) return;
    const entry = guestbookEntries.find((e) => Number(e.id) === Number(entryId));
    if (!entry) return;

    const fontKey = resolveSignatureFont(entry);
    const authorText = entry.raw_guest_name || entry.guest_name || 'Invitado';
    const rawMsg = (entry.raw_message || entry.message || '').trim();
    const formattedMsg = escapeHtml(rawMsg).replace(/\r?\n/g, '<br>');

    bookSigModalBody.className = `book-sig-modal-body sig-font-${fontKey}`;
    bookSigModalBody.innerHTML = `
      <p class="book-sig-message">${formattedMsg}</p>
      <div class="book-sig-footer">
        <span class="book-sig-author">— ${escapeHtml(authorText)}</span>
      </div>
    `;

    bookSigModal.classList.add('is-open');
    bookSigModal.setAttribute('aria-hidden', 'false');
  }

  function closeSignatureModal() {
    if (!bookSigModal) return;
    bookSigModal.classList.remove('is-open');
    bookSigModal.setAttribute('aria-hidden', 'true');
  }

  if (bookSigModalClose) bookSigModalClose.addEventListener('click', closeSignatureModal);
  if (bookSigModal) {
    bookSigModal.addEventListener('click', (e) => {
      if (e.target === bookSigModal) closeSignatureModal();
    });
  }

  function getGuestbookSnapshotKey(entries, pageSize, width, height) {
    const ids = (entries || []).map((e) => `${e.id}:${e.font_family || ''}`).join(',');
    return `${pageSize}|${width}x${height}|${ids}`;
  }

  function parkBookWriteView() {
    if (bookWriteView && bookWriteParking && bookWriteView.parentElement !== bookWriteParking) {
      bookWriteParking.appendChild(bookWriteView);
    }
  }

  function destroyBookPageFlip() {
    parkBookWriteView();
    if (bookPageFlipInstance) {
      try {
        bookPageFlipInstance.destroy();
      } catch (e) {}
      bookPageFlipInstance = null;
    }
    bookIsFlipping = false;
    lastMountedBookKey = '';
  }

  function updateBookChrome() {
    const map = getBookMap(isWideBook());
    currentBookIndex = Math.min(Math.max(0, currentBookIndex), map.backCoverIndex);
    syncBookLayout();
  }

  function renderGuestbookPage(targetIndex = currentBookIndex, forceRemount = false) {
    if (!bookFlipHostWrap) return;

    currentBookPageSize = computeBookPageSize();
    const spread = isWideBook();
    const map = getBookMap(spread);
    currentBookIndex = Math.min(Math.max(0, Number(targetIndex) || 0), map.backCoverIndex);
    syncBookLayout();

    const hostW = Math.floor(bookFlipHostWrap.clientWidth || 0);
    const hostH = Math.floor(bookFlipHostWrap.clientHeight || 0);
    if (hostW < 80 || hostH < 120) {
      return;
    }

    const nextKey = getGuestbookSnapshotKey(guestbookEntries, currentBookPageSize, hostW, hostH) + ':' + (spread ? 'spread' : 'single');
    if (!forceRemount && bookPageFlipInstance && lastMountedBookKey === nextKey) {
      const ui = bookPageFlipInstance.getUI && bookPageFlipInstance.getUI();
      if (ui && typeof ui.update === 'function') ui.update();
      return;
    }

    destroyBookPageFlip();
    bookFlipHostWrap.innerHTML = '';

    const hasPageFlipLib = typeof window.St !== 'undefined' && typeof window.St.PageFlip === 'function';
    const hostEl = document.createElement('div');
    hostEl.className = 'book-flip-host';

    // Actualizar las tapas 3D para modo móvil / tableta vertical
    const portraitFrontLid = document.getElementById('bookPortraitFrontLid');
    const portraitBackLid = document.getElementById('bookPortraitBackLid');
    if (portraitFrontLid) portraitFrontLid.innerHTML = buildFrontCoverHtml();
    if (portraitBackLid) portraitBackLid.innerHTML = buildBackCoverHtml();

    const pageNodes = [];

    if (spread) {
      // 0. Portada exterior (tapa dura)
      const frontCoverEl = document.createElement('div');
      frontCoverEl.className = 'book-stf-page book-stf-hard-page book-stf-front-cover';
      frontCoverEl.setAttribute('data-density', 'hard');
      frontCoverEl.innerHTML = buildFrontCoverHtml();
      hostEl.appendChild(frontCoverEl);
      pageNodes.push(frontCoverEl);

      // 1. Interior de la pasta delantera (tapa dura)
      const insideFrontEl = document.createElement('div');
      insideFrontEl.className = 'book-stf-page book-stf-hard-page book-stf-inside-front';
      insideFrontEl.setAttribute('data-density', 'hard');
      insideFrontEl.innerHTML = buildInsideFrontCoverHtml();
      hostEl.appendChild(insideFrontEl);
      pageNodes.push(insideFrontEl);
    }

    // Hoja de firma (índice 0 en StPageFlip portrait; índice 2 en escritorio/tableta apaisada)
    const writePageEl = document.createElement('div');
    writePageEl.className = 'book-stf-page book-stf-write-page';
    writePageEl.setAttribute('data-density', 'soft');
    const writePaperWrap = document.createElement('div');
    writePaperWrap.className = 'book-paper-page book-write-paper';
    writePaperWrap.setAttribute('data-book-side', spread ? 'right' : 'single');
    if (bookWriteView) {
      bookWriteView.classList.add('is-active');
      writePaperWrap.appendChild(bookWriteView);
    }
    writePageEl.appendChild(writePaperWrap);
    hostEl.appendChild(writePageEl);
    pageNodes.push(writePageEl);

    // Hojas de dedicatorias
    for (let p = 1; p <= map.sigPages; p++) {
      const pageEl = document.createElement('div');
      pageEl.className = 'book-stf-page book-stf-sig-page';
      pageEl.setAttribute('data-density', 'soft');
      pageEl.innerHTML = buildBookPaperHtml(p, spread);
      hostEl.appendChild(pageEl);
      pageNodes.push(pageEl);
    }

    if (spread) {
      // Hoja de guarda interior si las páginas de firmas son pares (para que la pasta trasera siempre sea hoja dura de 2 caras)
      if (map.guardIndex >= 0) {
        const guardEl = document.createElement('div');
        guardEl.className = 'book-stf-page book-stf-sig-page';
        guardEl.setAttribute('data-density', 'soft');
        guardEl.innerHTML =
          '<div class="book-paper-page book-paper-guard" data-book-side="left">' +
          '<div class="book-paper-running-head"><span>Libro de Honor · M &amp; R</span><span></span></div>' +
          '<div class="book-paper-empty book-paper-guard-body" aria-label="Hoja de guarda"><span class="book-guard-ornament" aria-hidden="true"></span></div>' +
          buildBookPageFooterHtml(map.sigPages + 1, map.sigPages, true) +
          '</div>';
        hostEl.appendChild(guardEl);
        pageNodes.push(guardEl);
      }

      // Interior de la pasta trasera (tapa dura)
      const insideBackEl = document.createElement('div');
      insideBackEl.className = 'book-stf-page book-stf-hard-page book-stf-inside-back';
      insideBackEl.setAttribute('data-density', 'hard');
      insideBackEl.innerHTML = buildInsideBackCoverHtml();
      hostEl.appendChild(insideBackEl);
      pageNodes.push(insideBackEl);

      // Contraportada exterior (tapa dura)
      const backCoverEl = document.createElement('div');
      backCoverEl.className = 'book-stf-page book-stf-hard-page book-stf-back-cover';
      backCoverEl.setAttribute('data-density', 'hard');
      backCoverEl.innerHTML = buildBackCoverHtml();
      hostEl.appendChild(backCoverEl);
      pageNodes.push(backCoverEl);
    }

    bookFlipHostWrap.appendChild(hostEl);

    if (!hasPageFlipLib) {
      lastMountedBookKey = nextKey;
      return;
    }

    try {
      // En portrait, StPageFlip solo contiene hojas interiores (write + firmas); portada y contraportada son tapas 3D CSS.
      const stfStartIndex = spread
        ? Math.min(Math.max(0, currentBookIndex), pageNodes.length - 1)
        : Math.min(Math.max(0, currentBookIndex === 0 ? 0 : (currentBookIndex >= map.backCoverIndex ? pageNodes.length - 1 : currentBookIndex - 1)), pageNodes.length - 1);
      bookPageFlipInstance = new window.St.PageFlip(hostEl, {
        width: spread ? Math.floor(hostW / 2) : hostW,
        height: hostH,
        size: 'fixed',
        autoSize: false,
        usePortrait: !spread,
        showCover: spread,
        startPage: stfStartIndex,
        drawShadow: true,
        maxShadowOpacity: 0.42,
        flippingTime: spread ? 620 : 500,
        showPageCorners: spread,
        swipeDistance: 999999,
        mobileScrollSupport: false,
        disableFlipByClick: true,
        useMouseEvents: true
      });

      bookPageFlipInstance.loadFromHTML(pageNodes);
      const renderer = bookPageFlipInstance.getRender();
      const setFlippingPage = renderer.setFlippingPage.bind(renderer);
      renderer.setFlippingPage = (page) => {
        setFlippingPage(page);
        const element = page && page.getElement && page.getElement();
        if (element && !element.classList.contains('book-stf-hard-page')) {
          element.classList.add('is-turning-verso');
        }
      };
      lastMountedBookKey = nextKey;

      const fc = bookPageFlipInstance.getFlipController && bookPageFlipInstance.getFlipController();
      const ui = bookPageFlipInstance.getUI && bookPageFlipInstance.getUI();

      let allowProgrammaticFlip = false;

      if (fc) {
        const isFlipBusy = () => {
          const state = typeof fc.getState === 'function' ? fc.getState() : 'read';
          const hasAnim = Boolean(fc.render && fc.render.animation !== null);
          return state === 'flipping' || hasAnim;
        };

        if (typeof fc.flip === 'function') {
          const origFlip = fc.flip.bind(fc);
          fc.flip = function (point) {
            if (isFlipBusy()) return;
            if (!allowProgrammaticFlip) return;
            return origFlip(point);
          };
        }

        if (typeof fc.fold === 'function') {
          fc.fold = function (point) {
            if (isFlipBusy()) return;
            if (this.calc === null) {
              if (!this.start(point)) {
                if (this.getState() !== 'read') this.setState('read');
                return;
              }
            }
            this.setState('user_fold');
            this.do(this.render.convertToPage(point));
          };
        }

        const wrapProgrammatic = (methodName) => {
          if (typeof fc[methodName] !== 'function') return;
          const orig = fc[methodName].bind(fc);
          fc[methodName] = function (...args) {
            if (this.getState() !== 'read' || isFlipBusy()) return;
            const settings = this.app.getSettings();
            const prevDisable = settings.disableFlipByClick;
            settings.disableFlipByClick = false;
            allowProgrammaticFlip = true;
            try {
              return orig(...args);
            } finally {
              allowProgrammaticFlip = false;
              settings.disableFlipByClick = prevDisable;
            }
          };
        };

        wrapProgrammatic('flipPrev');
        wrapProgrammatic('flipNext');
        wrapProgrammatic('flipToPage');

        if (typeof fc.stopMove === 'function') {
          const origStopMove = fc.stopMove.bind(fc);
          fc.stopMove = function () {
            if (this.calc === null) {
              if (this.getState() === 'user_fold') {
                this.setState('read');
              }
              return;
            }
            if (this.getState() !== 'user_fold' || isFlipBusy()) return;

            const isPortrait = this.render.getOrientation() === 'portrait';
            // En modo doble hoja (escritorio/tableta apaisada), delegar al stopMove nativo de StPageFlip
            // para respetar tapas duras (hard) y hojas blandas sin distorsiones.
            if (!isPortrait) {
              return origStopMove();
            }

            const pos = this.calc.getPosition();
            const rect = this.getBoundsRect();
            const corner = this.calc.getCorner() === 'bottom' ? 'bottom' : 'top';
            const targetY = corner === 'bottom' ? rect.height : 0;
            const dir = this.calc.getDirection();
            const dragDx = bookLastDragDx;
            bookLastDragDx = 0;

            let shouldFlip = false;
            if (dir === 0) {
              shouldFlip = dragDx <= -28 || (dragDx === 0 && pos.x <= rect.pageWidth * 0.45);
            } else {
              shouldFlip = dragDx >= 28 || (dragDx === 0 && pos.x <= -rect.pageWidth * 0.14);
            }

            if (shouldFlip) {
              this.setState('flipping');
              bookIsFlipping = true;
              lastFlipCommitTs = performance.now();
              this.animateFlippingTo(pos, { x: -rect.pageWidth, y: targetY }, true);
              return;
            }

            const wantPrevInstead = dir === 0 && dragDx >= 34 && currentBookIndex > 0;
            const wantNextInstead = dir === 1 && dragDx <= -34 && currentBookIndex < map.backCoverIndex;
            if (wantPrevInstead || wantNextInstead) {
              this.render.setBottomPage(null);
              this.render.setFlippingPage(null);
              this.render.clearShadow();
              this.setState('read');
              this.reset();
              bookIsFlipping = false;
              triggerBookFlip(wantPrevInstead ? 'prev' : 'next', corner);
              return;
            }

            this.animateFlippingTo(pos, { x: rect.pageWidth, y: targetY }, false);
          };
        }
      }

      if (ui && typeof ui.removeHandlers === 'function' && typeof ui.setHandlers === 'function') {
        const origRemoveHandlers = ui.removeHandlers.bind(ui);
        const origSetHandlers = ui.setHandlers.bind(ui);
        let touchStartTimer = null;
        let activeTouchId = null;

        const clearTouchTimer = () => {
          if (touchStartTimer !== null) {
            clearTimeout(touchStartTimer);
            touchStartTimer = null;
          }
        };

        const isBusyForInput = () => {
          if (bookIsFlipping || (performance.now() - lastFlipEndTs < BOOK_FLIP_SETTLE_MS)) return true;
          if (!fc) return false;
          const st = typeof fc.getState === 'function' ? fc.getState() : 'read';
          return st !== 'read' || Boolean(fc.render && fc.render.animation !== null);
        };

        const findTouchById = (touchList, id) => {
          for (let i = 0; i < touchList.length; i++) {
            if (touchList[i].identifier === id) return touchList[i];
          }
          return null;
        };

        origRemoveHandlers();
        ui.swipeTimeout = 75;
        ui.swipeDistance = 999999;

        ui.onMouseDown = (e) => {
          if (e.button !== 0 || !ui.checkTarget(e.target)) return;
          if (isInteractiveBookTarget(e.target)) return;
          if (isBusyForInput()) return;
          const pos = ui.getMousePos(e.clientX, e.clientY);
          ui.app.startUserTouch(pos);
          e.preventDefault();
        };

        ui.onMouseMove = (e) => {
          if (fc && fc.getState && fc.getState() === 'flipping') return;
          const pos = ui.getMousePos(e.clientX, e.clientY);
          ui.app.userMove(pos, false);
        };

        ui.onMouseUp = (e) => {
          if (!ui.app.isUserTouch) return;
          const pos = ui.getMousePos(e.clientX, e.clientY);
          ui.app.userStop(pos, false);
        };

        ui.onTouchStart = (e) => {
          if (!ui.checkTarget(e.target) || e.changedTouches.length === 0) return;
          if (isInteractiveBookTarget(e.target)) return;
          if (!ui.app.getSettings().mobileScrollSupport && e.cancelable) {
            e.preventDefault();
          }
          if (activeTouchId !== null || isBusyForInput()) return;

          const touch = e.changedTouches[0];
          const pos = ui.getMousePos(touch.clientX, touch.clientY);
          activeTouchId = touch.identifier;
          ui.touchPoint = { point: pos, time: Date.now() };
          clearTouchTimer();
          touchStartTimer = setTimeout(() => {
            touchStartTimer = null;
            if (ui.touchPoint !== null && activeTouchId === touch.identifier && !isBusyForInput()) {
              ui.app.startUserTouch(pos);
            }
          }, ui.swipeTimeout);
        };

        ui.onTouchMove = (e) => {
          if (activeTouchId === null) return;
          const touch = findTouchById(e.changedTouches, activeTouchId);
          if (!touch) return;
          if (fc && fc.getState && fc.getState() === 'flipping') return;

          const pos = ui.getMousePos(touch.clientX, touch.clientY);
          if (!spread && ui.touchPoint !== null && !ui.app.isUserTouch) {
            const dxMove = pos.x - ui.touchPoint.point.x;
            const dyMove = Math.abs(pos.y - ui.touchPoint.point.y);
            const elapsedMs = Date.now() - ui.touchPoint.time;
            if (Math.abs(dxMove) > 10 && Math.abs(dxMove) > dyMove && elapsedMs >= 55 && !isBusyForInput()) {
              clearTouchTimer();
              // En portrait, solo arrastrar hoja interior de StPageFlip si existe otra hoja interior en esa dirección.
              // En primera/última hoja interior, dejar que finishGesture cierre suavemente la portada o contraportada 3D.
              if (dxMove < 0 && currentBookIndex >= map.writeIndex && currentBookIndex < map.lastSigIndex) {
                const startPt = { x: Math.max(pos.x, hostW * 0.72), y: ui.touchPoint.point.y };
                if (fc && fc.calc === null && typeof fc.start === 'function') fc.start(startPt);
                ui.app.startUserTouch(ui.touchPoint.point);
              } else if (dxMove > 0 && currentBookIndex > map.writeIndex && currentBookIndex <= map.lastSigIndex) {
                const startPt = { x: 10, y: ui.touchPoint.point.y };
                if (fc && fc.calc === null && typeof fc.start === 'function') fc.start(startPt);
                ui.app.startUserTouch(ui.touchPoint.point);
              }
            }
          }
          if (ui.app.isUserTouch) {
            ui.app.userMove(pos, true);
          }
        };

        ui.onTouchEnd = (e) => {
          if (activeTouchId === null) return;
          const touch = findTouchById(e.changedTouches, activeTouchId);
          if (!touch) return;

          clearTouchTimer();
          const pos = ui.getMousePos(touch.clientX, touch.clientY);
          activeTouchId = null;
          ui.touchPoint = null;
          if (ui.app.isUserTouch) {
            ui.app.userStop(pos, false);
          }
        };

        ui.onTouchCancel = (e) => {
          if (activeTouchId === null) return;
          const touch = findTouchById(e.changedTouches, activeTouchId);
          if (!touch) return;

          clearTouchTimer();
          activeTouchId = null;
          ui.touchPoint = null;
          if (ui.app.isUserTouch) {
            ui.app.userStop({ x: 0, y: 0 }, true);
          }
        };

        ui.removeHandlers = () => {
          clearTouchTimer();
          activeTouchId = null;
          ui.touchPoint = null;
          window.removeEventListener('touchcancel', ui.onTouchCancel);
          origRemoveHandlers();
        };

        ui.setHandlers = () => {
          origSetHandlers();
          if (ui.app.getSettings().useMouseEvents) {
            window.addEventListener('touchcancel', ui.onTouchCancel);
          }
        };

        ui.setHandlers();
      }

      bookPageFlipInstance.on('flip', (e) => {
        const now = performance.now();
        lastFlipCommitTs = now;
        lastFlipEndTs = now;
        const stfIndex = Number(e && e.data !== undefined ? e.data : 0);
        if (spread) {
          currentBookIndex = Math.min(Math.max(0, stfIndex), map.backCoverIndex);
        } else {
          currentBookIndex = Math.min(Math.max(map.writeIndex, stfIndex + 1), map.lastSigIndex);
        }
        if (bookWriteView && bookWriteView.contains(document.activeElement) && currentBookIndex !== map.writeIndex && currentBookIndex !== map.insideFrontIndex) {
          document.activeElement.blur();
        }
        updateBookChrome();
      });

      bookPageFlipInstance.on('changeState', (e) => {
        const state = e && e.data ? String(e.data) : 'read';
        bookIsFlipping = state !== 'read';
        if (state === 'read') {
          bookFlipHostWrap.querySelectorAll('.is-turning-verso').forEach((page) => page.classList.remove('is-turning-verso'));
        }
        if (bookFlipStage) {
          bookFlipStage.classList.toggle('is-dragging', state === 'user_fold');
        }
      });
    } catch (err) {
      console.error('Error iniciando StPageFlip:', err);
      destroyBookPageFlip();
    }
  }

  function isBookFlipBusy() {
    if (!bookPageFlipInstance) return false;
    const fc = bookPageFlipInstance.getFlipController && bookPageFlipInstance.getFlipController();
    if (!fc) return bookIsFlipping;
    const state = typeof fc.getState === 'function' ? fc.getState() : 'read';
    return state !== 'read' || Boolean(fc.render && fc.render.animation !== null);
  }

  function isBookFlipLocked() {
    return isBookFlipBusy() || (performance.now() - lastFlipEndTs < BOOK_FLIP_SETTLE_MS);
  }

  function flipToBookIndex(targetIndex, corner = 'bottom') {
    const map = getBookMap(isWideBook());
    const safeTarget = Math.min(Math.max(0, Number(targetIndex) || 0), map.backCoverIndex);

    // En móvil / tableta vertical, portada (0) y contraportada (backCoverIndex) se animan con tapas 3D CSS
    if (!map.spread) {
      if (bookWriteView && bookWriteView.contains(document.activeElement) && safeTarget !== map.writeIndex) {
        document.activeElement.blur();
      }
      if (safeTarget === 0 || safeTarget === map.backCoverIndex) {
        if (bookPageFlipInstance) {
          try {
            bookPageFlipInstance.turnToPage(safeTarget === 0 ? 0 : map.lastSigIndex - 1);
          } catch (e) {}
        }
        currentBookIndex = safeTarget;
        lastFlipCommitTs = performance.now();
        lastFlipEndTs = performance.now();
        updateBookChrome();
        return true;
      }
      const stfTarget = Math.min(Math.max(0, safeTarget - 1), map.lastSigIndex - 1);
      const comingFromCover = currentBookIndex === 0 || currentBookIndex >= map.backCoverIndex;
      if (comingFromCover) {
        if (bookPageFlipInstance) {
          try {
            bookPageFlipInstance.turnToPage(stfTarget);
          } catch (e) {}
        }
        currentBookIndex = safeTarget;
        lastFlipCommitTs = performance.now();
        lastFlipEndTs = performance.now();
        updateBookChrome();
        return true;
      }
      if (!bookPageFlipInstance) {
        renderGuestbookPage(safeTarget);
        return true;
      }
      if (isBookFlipLocked()) return false;
      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try {
        if (reduceMotion) {
          bookPageFlipInstance.turnToPage(stfTarget);
          currentBookIndex = safeTarget;
          updateBookChrome();
          return true;
        }
        lastFlipCommitTs = performance.now();
        bookIsFlipping = true;
        bookPageFlipInstance.flip(stfTarget, corner);
        if (!isBookFlipBusy()) {
          bookIsFlipping = false;
          currentBookIndex = safeTarget;
          updateBookChrome();
        }
        return true;
      } catch (err) {
        bookIsFlipping = false;
        try {
          bookPageFlipInstance.turnToPage(stfTarget);
          currentBookIndex = safeTarget;
          updateBookChrome();
        } catch (e2) {}
        return false;
      }
    }

    if (!bookPageFlipInstance) {
      renderGuestbookPage(safeTarget);
      return true;
    }
    if (isBookFlipLocked()) return false;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      if (reduceMotion) {
        bookPageFlipInstance.turnToPage(safeTarget);
        currentBookIndex = safeTarget;
        updateBookChrome();
        return true;
      }
      lastFlipCommitTs = performance.now();
      bookIsFlipping = true;
      if (safeTarget === 0) syncBookLayout('front');
      else if (safeTarget >= map.backCoverIndex) syncBookLayout('back');
      else syncBookLayout('open');
      bookPageFlipInstance.flip(safeTarget, corner);
      if (!isBookFlipBusy()) {
        bookIsFlipping = false;
        currentBookIndex = safeTarget;
        updateBookChrome();
      }
      return true;
    } catch (err) {
      bookIsFlipping = false;
      try {
        bookPageFlipInstance.turnToPage(safeTarget);
        currentBookIndex = safeTarget;
        updateBookChrome();
      } catch (e2) {}
      return false;
    }
  }

  function triggerBookFlip(dir, corner = 'bottom') {
    const map = getBookMap(isWideBook());
    const canNext = currentBookIndex < map.backCoverIndex;
    const canPrev = currentBookIndex > 0;
    if ((dir === 'next' && !canNext) || (dir === 'prev' && !canPrev)) return false;

    // En portrait, abrir portada o cerrar contraportada usa las tapas 3D CSS
    if (!map.spread) {
      if (dir === 'next' && currentBookIndex === 0) {
        return flipToBookIndex(map.writeIndex, corner);
      }
      if (dir === 'next' && currentBookIndex === map.lastSigIndex) {
        return flipToBookIndex(map.backCoverIndex, corner);
      }
      if (dir === 'prev' && currentBookIndex === map.writeIndex) {
        return flipToBookIndex(0, corner);
      }
      if (dir === 'prev' && currentBookIndex >= map.backCoverIndex) {
        return flipToBookIndex(map.lastSigIndex, corner);
      }
    }

    if (bookPageFlipInstance) {
      if (isBookFlipLocked()) return false;
      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) {
        const step = map.spread && currentBookIndex > 0 && currentBookIndex < map.backCoverIndex ? 2 : 1;
        const nextIdx = dir === 'next' ? Math.min(map.backCoverIndex, currentBookIndex + step) : Math.max(0, currentBookIndex - step);
        return flipToBookIndex(nextIdx, corner);
      }
      try {
        lastFlipCommitTs = performance.now();
        bookIsFlipping = true;
        if (map.spread) {
          if (dir === 'next' && currentBookIndex === 0) syncBookLayout('open');
          else if (dir === 'next' && currentBookIndex >= map.insideBackIndex - 1) syncBookLayout('back');
          else if (dir === 'prev' && currentBookIndex >= map.backCoverIndex) syncBookLayout('open');
          else if (dir === 'prev' && currentBookIndex <= map.writeIndex) syncBookLayout('front');
        }
        if (dir === 'next') {
          bookPageFlipInstance.flipNext(corner);
        } else {
          bookPageFlipInstance.flipPrev(corner);
        }
        if (!isBookFlipBusy()) {
          bookIsFlipping = false;
          return false;
        }
        return true;
      } catch (err) {
        bookIsFlipping = false;
      }
    }
    return false;
  }

  function handleBookAction(action) {
    const map = getBookMap(isWideBook());
    if (action === 'open-write') {
      flipToBookIndex(map.writeIndex);
    } else if (action === 'open-read') {
      flipToBookIndex(map.firstSigIndex);
    } else if (action === 'open-front') {
      flipToBookIndex(map.frontCoverIndex);
    } else if (action === 'open-back') {
      flipToBookIndex(map.backCoverIndex);
    }
  }

  function initBookSignatureTap() {
    if (!bookFlipStage || !bookFlipHostWrap) return;

    let gestureActive = false;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let indexAtStart = 0;
    let tapEntryId = null;
    let startedOnInteractive = false;
    let swipeLockedAtStart = false;
    let lastSwipeHandledTs = 0;
    let hostRect = null;

    // Clics en botones de acción y flechas de esquina dentro de cualquier hoja o pasta (incluye tapas 3D portrait)
    bookFlipStage.addEventListener('click', (e) => {
      const actionBtn = e.target && e.target.closest ? e.target.closest('[data-book-action]') : null;
      if (actionBtn) {
        e.preventDefault();
        e.stopPropagation();
        if (performance.now() - lastSwipeHandledTs < 220) return;
        if (!isSubmittingSignature) handleBookAction(actionBtn.dataset.bookAction);
        return;
      }
      const navBtn = e.target && e.target.closest ? e.target.closest('[data-book-dir]') : null;
      if (!navBtn || navBtn.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      if (performance.now() - lastSwipeHandledTs < 280) return;
      if (isBookFlipLocked()) return;
      const dir = navBtn.dataset.bookDir;
      if (dir === 'prev' || dir === 'next') {
        triggerBookFlip(dir, 'bottom');
      }
    });

    bookFlipStage.addEventListener('mousedown', (e) => {
      if (e.button !== 0) {
        e.stopPropagation();
      }
    }, true);

    window.addEventListener('blur', () => {
      gestureActive = false;
      pointerId = null;
      tapEntryId = null;
      startedOnInteractive = false;
      swipeLockedAtStart = false;
      bookLastDragDx = 0;
      if (bookPageFlipInstance && bookPageFlipInstance.isUserTouch) {
        bookPageFlipInstance.userStop({ x: 0, y: 0 }, true);
      }
    });

    bookFlipStage.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (isInteractiveBookTarget(e.target)) {
        startedOnInteractive = true;
        return;
      }
      if (gestureActive || isBookFlipBusy()) return;

      gestureActive = true;
      startedOnInteractive = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startTime = performance.now();
      indexAtStart = currentBookIndex;
      bookLastDragDx = 0;
      hostRect = bookFlipStage.getBoundingClientRect();

      swipeLockedAtStart = isBookFlipLocked();
      const entryEl = e.target && e.target.closest ? e.target.closest('.book-signature-entry') : null;
      tapEntryId = entryEl ? entryEl.dataset.entryId : null;
    }, true);

    window.addEventListener('pointermove', (e) => {
      if (!gestureActive || e.pointerId !== pointerId) return;
      bookLastDragDx = e.clientX - startX;
    }, { passive: true });

    const finishGesture = (e) => {
      if (!gestureActive || e.pointerId !== pointerId) return;
      gestureActive = false;
      pointerId = null;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const dist = Math.hypot(dx, dy);
      const elapsed = performance.now() - startTime;
      const rect = hostRect || bookFlipHostWrap.getBoundingClientRect();
      const relX = startX - rect.left;
      const relY = startY - rect.top;
      const corner = relY < rect.height / 2 ? 'top' : 'bottom';
      const map = getBookMap(isWideBook());
      const capturedStartTime = startTime;
      const capturedIndexAtStart = indexAtStart;
      const capturedTapEntryId = tapEntryId;
      const capturedStartedOnInteractive = startedOnInteractive;
      const capturedSwipeLockedAtStart = swipeLockedAtStart;

      tapEntryId = null;
      startedOnInteractive = false;
      swipeLockedAtStart = false;

      if (capturedStartedOnInteractive) return;

      const commitSingleFlipIfStillIdle = (dir) => {
        if (capturedSwipeLockedAtStart || isBookFlipLocked()) return;
        if (lastFlipCommitTs >= capturedStartTime || currentBookIndex !== capturedIndexAtStart) {
          return;
        }
        triggerBookFlip(dir, corner);
      };

      // 1. Deslizamiento horizontal suave
      if (Math.abs(dx) >= 34 && Math.abs(dx) > Math.abs(dy) * 1.05 && elapsed < 1300) {
        const dir = dx < 0 ? 'next' : 'prev';
        if ((dir === 'next' && currentBookIndex < map.backCoverIndex) || (dir === 'prev' && currentBookIndex > 0)) {
          lastSwipeHandledTs = performance.now();
          const stfDragging = Boolean(bookPageFlipInstance && bookPageFlipInstance.isUserTouch);
          if (!stfDragging) {
            commitSingleFlipIfStillIdle(dir);
          } else {
            setTimeout(() => commitSingleFlipIfStillIdle(dir), 25);
          }
          return;
        }
      }

      // 2. Toque corto (sin arrastre)
      if (dist < 10 && elapsed < 380) {
        // En portada cerrada, tocar cualquier zona libre abre el libro
        if (currentBookIndex === 0) {
          commitSingleFlipIfStillIdle('next');
          return;
        }
        const edgeZone = 42;
        if (relX >= rect.width - edgeZone && currentBookIndex < map.backCoverIndex) {
          commitSingleFlipIfStillIdle('next');
          return;
        }
        if (relX <= edgeZone && currentBookIndex > 0) {
          commitSingleFlipIfStillIdle('prev');
          return;
        }
        if (capturedTapEntryId && !isBookFlipBusy()) {
          openSignatureModal(capturedTapEntryId);
        }
      }
    };

    window.addEventListener('pointerup', finishGesture, { passive: true });
    window.addEventListener('pointercancel', () => {
      gestureActive = false;
      pointerId = null;
      tapEntryId = null;
      startedOnInteractive = false;
      swipeLockedAtStart = false;
      bookLastDragDx = 0;
    }, { passive: true });
  }

  let bookResizeTimer = null;
  function scheduleBookResize() {
    if (shouldFreezeLayoutForLandscape()) return;
    if (!bookFlipStage || !bookFlipHostWrap) return;
    // No destruir/remontar mientras el invitado escribe o firma (teclado móvil cerrándose)
    if (isSubmittingSignature) return;
    if (bookWriteView && bookWriteView.contains(document.activeElement)) return;
    clearTimeout(bookResizeTimer);
    bookResizeTimer = setTimeout(() => {
      if (!bookIsFlipping && !isSubmittingSignature && !shouldFreezeLayoutForLandscape() && !(bookWriteView && bookWriteView.contains(document.activeElement))) {
        renderGuestbookPage(currentBookIndex);
      }
    }, 180);
  }
  window.addEventListener('resize', scheduleBookResize);
  window.addEventListener('boda:portrait-restored', scheduleBookResize);
  if (bookFlipHostWrap && 'ResizeObserver' in window) {
    let lastBookWidth = -1, lastBookHeight = -1;
    const bookSizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      const width = Math.floor(rect.width), height = Math.floor(rect.height);
      if (width === lastBookWidth && height === lastBookHeight) return;
      lastBookWidth = width; lastBookHeight = height;
      if (width >= 80 && height >= 120) scheduleBookResize();
    });
    bookSizeObserver.observe(bookFlipHostWrap);
  }
  if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleBookResize);

  async function loadGuestbook() {
    if (!bookFlipHostWrap) return;
    try {
      const res = await fetch('/api/guestbook');
      const data = await res.json();
      if (data.success && Array.isArray(data.entries)) {
        guestbookEntries = data.entries;
        const map = getBookMap(isWideBook());
        if (celebratingSignatureId !== null) {
          currentBookPageSize = computeBookPageSize();
          const index = guestbookEntries.findIndex((entry) => Number(entry.id) === celebratingSignatureId);
          if (index >= 0) {
            const sigPageNum = Math.floor(index / currentBookPageSize);
            currentBookIndex = map.firstSigIndex + sigPageNum;
          }
        }
        renderGuestbookPage(currentBookIndex);
      }
    } catch (e) {
      console.error('Error cargando libro de firmas:', e);
      renderGuestbookPage(currentBookIndex);
    }
  }

  function initGuestbookChips() {
    document.querySelectorAll('.gb-chip-btn').forEach((chip) => {
      chip.addEventListener('click', () => {
        const text = chip.dataset.msg;
        if (guestbookMsgInput && text) {
          guestbookMsgInput.value = text;
          guestbookMsgInput.focus();
        }
      });
    });
  }

  // Animación de pluma firmando el libro mientras se guarda la dedicatoria
  let signingAnimFrame = null;
  let isSubmittingSignature = false;

  function startSigningPenAnimation(authorName) {
    if (!bookSigningOverlay) return;
    if (signingAnimFrame) {
      cancelAnimationFrame(signingAnimFrame);
      signingAnimFrame = null;
    }

    if (bookSigningAuthorLabel) {
      bookSigningAuthorLabel.textContent = authorName ? `— ${authorName}` : '';
    }

    bookSigningOverlay.classList.add('is-active');
    bookSigningOverlay.setAttribute('aria-hidden', 'false');

    if (!bookSigningPath || !bookSigningPen || typeof bookSigningPath.getTotalLength !== 'function') {
      return;
    }

    const totalLen = bookSigningPath.getTotalLength();
    bookSigningPath.style.strokeDasharray = `${totalLen}`;
    bookSigningPath.style.strokeDashoffset = `${totalLen}`;

    const drawMs = 1150;
    const holdMs = 280;
    const cycleMs = drawMs + holdMs;
    const startedAt = performance.now();

    const step = (now) => {
      if (!bookSigningOverlay.classList.contains('is-active')) {
        signingAnimFrame = null;
        return;
      }

      const elapsed = (now - startedAt) % cycleMs;
      const rawT = Math.min(1, elapsed / drawMs);
      // Curva suave con sensación natural de pulso de mano
      const eased = rawT < 0.5
        ? 2 * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

      const curLen = totalLen * eased;
      bookSigningPath.style.strokeDashoffset = `${(totalLen - curLen).toFixed(2)}`;

      const pt = bookSigningPath.getPointAtLength(curLen);
      const ptAhead = bookSigningPath.getPointAtLength(Math.min(totalLen, curLen + 2.5));
      const tilt = Math.max(-7, Math.min(7, (ptAhead.y - pt.y) * 2.1));

      bookSigningPen.setAttribute('transform', `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)}) rotate(${tilt.toFixed(2)})`);
      if (bookSigningInkDot) {
        bookSigningInkDot.setAttribute('cx', pt.x.toFixed(2));
        bookSigningInkDot.setAttribute('cy', pt.y.toFixed(2));
        bookSigningInkDot.setAttribute('opacity', rawT < 1 ? '0.88' : '0');
      }

      signingAnimFrame = requestAnimationFrame(step);
    };

    signingAnimFrame = requestAnimationFrame(step);
  }

  function stopSigningPenAnimation() {
    if (signingAnimFrame) {
      cancelAnimationFrame(signingAnimFrame);
      signingAnimFrame = null;
    }
    if (bookSigningOverlay) {
      bookSigningOverlay.classList.remove('is-active');
      bookSigningOverlay.setAttribute('aria-hidden', 'true');
    }
  }

  if (guestbookForm) {
    guestbookForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isSubmittingSignature) return;

      const author = guestbookAuthorInput ? guestbookAuthorInput.value.trim() : '';
      const message = guestbookMsgInput ? guestbookMsgInput.value.trim() : '';

      if (!author || !message) {
        showToast('Por favor escribe tu nombre y tu dedicatoria.', 'warning', 'Completa tu firma');
        return;
      }

      const submitBtn = guestbookForm.querySelector('button[type="submit"]');
      isSubmittingSignature = true;
      if (submitBtn) submitBtn.disabled = true;
      if (document.activeElement && typeof document.activeElement.blur === 'function' && (guestbookForm.contains(document.activeElement) || (bookWriteView && bookWriteView.contains(document.activeElement)))) {
        document.activeElement.blur();
      }
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
      startSigningPenAnimation(author);

      const minAnimDelay = new Promise((resolve) => setTimeout(resolve, 1250));

      try {
        const token = currentGuest ? currentGuest.token : (localStorage.getItem('mr_guest_token') || '');
        const res = await fetch('/api/guestbook', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Guest-Token': token
          },
          body: JSON.stringify({ name: author, message })
        });
        const data = await res.json();
        if (data.success) {
          // Dejar que la pluma complete el trazo elegante antes de abrir la hoja con la nueva firma
          await minAnimDelay;
          stopSigningPenAnimation();
          if (guestbookMsgInput) guestbookMsgInput.value = '';
          if (data.entry) {
            celebratingSignatureId = Number(data.entry.id);
            clearTimeout(signatureCelebrationTimer);
            signatureCelebrationTimer = setTimeout(() => {
              celebratingSignatureId = null;
              document.querySelectorAll('.is-new-signature').forEach((entry) => entry.classList.remove('is-new-signature'));
              if (signatureRevealCleanup) signatureRevealCleanup();
            }, 12000);
            guestbookEntries = [data.entry, ...guestbookEntries.filter((x) => Number(x.id) !== Number(data.entry.id))];
          }
          const map = getBookMap(isWideBook());
          currentBookIndex = map.firstSigIndex;
          renderGuestbookPage(currentBookIndex, true);
        } else {
          stopSigningPenAnimation();
          showToast(data.error || 'No se pudo guardar tu firma.', 'error', 'No se pudo guardar');
        }
      } catch (err) {
        stopSigningPenAnimation();
        showToast('Error de conexión al enviar tu firma.', 'error', 'Sin conexión');
      } finally {
        isSubmittingSignature = false;
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  // =====================================================================
  // INICIALIZACIÓN
  // =====================================================================
  initScrollNavigation();
  initPWA();
  initPreloader();
  initHeroSlideshow();
  initFallingPetals();
  initGuestbookChips();
  initBookSignatureTap();
  initGalleryInfiniteScroll();
  applyUploadClosedUI();
  checkGuestSession();

  if (standbyGrid) loadStandbyFromCache();
  if (galleryGrid) loadGallery(false);
  if (bookFlipHostWrap) {
    renderGuestbookPage(0);
    loadGuestbook();
  }
})();
