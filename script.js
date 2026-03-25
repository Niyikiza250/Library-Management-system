// Library Management System - JavaScript

const SESSION_USER_KEY = 'library_current_user';
const SESSION_ADMIN_PROFILE_KEY = 'library_admin_profile';

let books = [];
let members = [];
let transactions = [];
let bookComments = [];
let adminProfile = null;
let appInitialized = false;

const Database = {
    books: {
        getAll: () => books,
        findById: (id) => books.find(book => String(book.id) === String(id))
    },
    members: {
        getAll: () => members,
        findById: (id) => members.find(member => String(member.id) === String(id))
    },
    bookComments: {
        getAll: () => bookComments
    },
    transactions: {
        getAll: () => transactions
    }
};

function normalizeBook(book) {
    return {
        ...book,
        id: String(book.id),
        copies: Number(book.copies ?? book.total_copies ?? 0),
        availableCopies: Number(book.availableCopies ?? book.available_copies ?? 0),
        coverImage: book.coverImage ?? book.cover_image ?? null
    };
}

function normalizeMember(member) {
    return {
        ...member,
        id: String(member.id),
        phone: member.phone || '',
        address: member.address || '',
        profilePicture: member.profilePicture ?? member.profile_pic ?? null
    };
}

function normalizeTransaction(transaction) {
    return {
        ...transaction,
        id: String(transaction.id),
        memberId: String(transaction.memberId ?? transaction.member_id),
        bookId: String(transaction.bookId ?? transaction.book_id),
        date: transaction.date ?? transaction.borrow_date ?? '',
        dueDate: transaction.dueDate ?? transaction.due_date ?? '',
        returnDate: transaction.returnDate ?? transaction.return_date ?? '',
        type: transaction.type ?? 'borrow'
    };
}

function normalizeComment(comment) {
    return {
        ...comment,
        id: String(comment.id),
        memberId: String(comment.memberId ?? comment.member_id),
        bookId: String(comment.bookId ?? comment.book_id),
        memberName: comment.memberName ?? comment.member_name ?? 'Member',
        date: comment.date ?? comment.created_at ?? ''
    };
}

async function apiRequest(url, data = {}, method = 'POST') {
    const options = { method };

    if (method.toUpperCase() === 'GET') {
        const query = new URLSearchParams(data).toString();
        url = query ? `${url}${url.includes('?') ? '&' : '?'}${query}` : url;
    } else {
        options.headers = {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
        };
        options.body = new URLSearchParams(data).toString();
    }

    const response = await fetch(url, options);
    const payload = await response.json();
    if (!response.ok || payload.error) {
        throw new Error(payload.error || 'Request failed');
    }
    return payload;
}

async function refreshBooks() {
    const payload = await apiRequest('books.php', { action: 'get' }, 'GET');
    books = (payload.books || []).map(normalizeBook);
    return books;
}

async function refreshMembers() {
    const payload = await apiRequest('auth.php', { action: 'get_members' }, 'GET');
    members = (payload.members || []).map(normalizeMember);
    return members;
}

async function refreshTransactions() {
    const params = { action: 'get' };
    if (currentUser.role === 'member' && currentUser.memberId) {
        params.member_id = currentUser.memberId;
    }

    const payload = await apiRequest('transactions.php', params, 'GET');
    transactions = (payload.transactions || []).map(normalizeTransaction);
    return transactions;
}

async function refreshComments() {
    if (currentUser.role !== 'librarian') {
        bookComments = [];
        return bookComments;
    }

    const payload = await apiRequest('comments.php', { action: 'get' }, 'GET');
    bookComments = (payload.comments || []).map(normalizeComment);
    return bookComments;
}

async function refreshAdminProfile() {
    if (currentUser.role !== 'librarian') {
        adminProfile = null;
        return null;
    }

    const payload = await apiRequest('auth.php', { action: 'get_admin_profile' }, 'GET');
    adminProfile = payload.admin
        ? {
            ...payload.admin,
            id: String(payload.admin.id),
            profilePicture: payload.admin.profile_pic ?? null
        }
        : null;
    sessionStorage.setItem(SESSION_ADMIN_PROFILE_KEY, JSON.stringify(adminProfile));
    return adminProfile;
}

async function refreshAppData() {
    await Promise.all([
        refreshBooks(),
        refreshMembers(),
        refreshTransactions(),
        refreshComments(),
        refreshAdminProfile()
    ]);
}

// Current user session
let currentUser = {
    role: null,
    memberId: null,
    name: null
};

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    initializePublicHome();
    initializeLogin();
    await checkAuth();
});

function openLoginModal() {
    const modal = document.getElementById('login-modal');
    if (!modal) return;
    modal.classList.add('active');
}

function initializePublicHome() {
    // Show public home page first
    const publicHome = document.getElementById('public-home');
    const appContainer = document.getElementById('app-container');
    
    if (publicHome) {
        publicHome.style.display = 'block';
        renderPublicBooks();
        setupPublicSearch();
        
        // Login button handler
        const loginBtn = document.getElementById('public-login-btn');
        if (loginBtn) {
            loginBtn.addEventListener('click', openLoginModal);
        }
    }
}

async function checkAuth() {
    const savedUser = sessionStorage.getItem(SESSION_USER_KEY);
    if (savedUser) {
        currentUser = JSON.parse(savedUser);
        await showApp();
    } else {
        try {
            await refreshBooks();
            renderPublicBooks();
        } catch (error) {
            showNotification(error.message, 'error');
        }
    }
}

async function showApp() {
    const publicHome = document.getElementById('public-home');
    const appContainer = document.getElementById('app-container');
    
    if (publicHome) publicHome.style.display = 'none';
    if (appContainer) {
        appContainer.style.display = 'flex';
        await initializeApp();
    }
}

// OTP state
let otpSession = { identifier: null, expiry: null, userData: null, timerInterval: null };

// Login & Registration System
function initializeLogin() {
    const loginForm = document.getElementById('login-form');
    const roleSelect = document.getElementById('login-role');
    if (!loginForm || !roleSelect) return;

    roleSelect.addEventListener('change', (e) => {
        const role = e.target.value;
        const emailGroup = document.getElementById('login-email-group');
        const passwordGroup = document.getElementById('login-password-group');
        if (role) {
            if (emailGroup) emailGroup.style.display = 'block';
            if (passwordGroup) passwordGroup.style.display = 'block';
        } else {
            if (emailGroup) emailGroup.style.display = 'none';
            if (passwordGroup) passwordGroup.style.display = 'none';
        }
    });

    loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        handleLogin();
    });

    document.getElementById('open-register-btn')?.addEventListener('click', () => {
        document.getElementById('login-modal').classList.remove('active');
        document.getElementById('register-modal').classList.add('active');
    });

    document.getElementById('back-to-login-btn')?.addEventListener('click', () => {
        document.getElementById('register-modal').classList.remove('active');
        document.getElementById('login-modal').classList.add('active');
    });

    document.getElementById('register-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        handleRegister();
    });

    document.getElementById('register-profile-picture')?.addEventListener('change', function (e) {
        const file = e.target.files[0];
        const preview = document.getElementById('register-profile-preview');
        if (file && preview) {
            const reader = new FileReader();
            reader.onload = (ev) => {
                preview.innerHTML = '<img src="' + ev.target.result + '" alt="Profile">';
            };
            reader.readAsDataURL(file);
        }
    });

    // OTP verify button
    document.getElementById('otp-verify-btn')?.addEventListener('click', verifyOTP);
    document.getElementById('otp-resend-btn')?.addEventListener('click', resendOTP);
    document.getElementById('otp-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') verifyOTP();
    });
}

async function handleLogin() {
    const role = document.getElementById('login-role').value;
    const email = document.getElementById('login-email')?.value.trim();
    const password = document.getElementById('login-password')?.value;

    if (!role) { showNotification('Please select a role', 'error'); return; }
    if (!email || !password) { showNotification('Please enter email and password', 'error'); return; }

    try {
        if (role === 'librarian') {
            const payload = await apiRequest('auth.php', {
                action: 'admin_login',
                email,
                password
            });
            await sendOTP(email, {
                role: 'librarian',
                adminId: String(payload.admin.id),
                memberId: null,
                name: payload.admin.name
            });
            return;
        }

        const payload = await apiRequest('auth.php', {
            action: 'login',
            email,
            password
        });
        await sendOTP(email, {
            role: 'member',
            memberId: String(payload.member.id),
            name: payload.member.name
        });
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function completeLogin(userData) {
    clearInterval(otpSession.timerInterval);
    dismissOTPNotification();
    otpSession = { identifier: null, expiry: null, userData: null, timerInterval: null };
    currentUser = userData;
    sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(currentUser));
    document.getElementById('login-modal')?.classList.remove('active');
    const otpModal = document.getElementById('otp-modal');
    otpModal?.classList.remove('active');
    otpModal?.setAttribute('hidden', 'hidden');
    showNotification(`Welcome ${currentUser.name}!`, 'success');
    await showApp();
}

async function sendOTP(email, userData) {
    const payload = await apiRequest('otp.php', {
        action: 'generate',
        identifier: email,
        role: userData.role
    });
    const expiry = Number(payload.expires_at_epoch_ms)
        || (Date.parse(String(payload.expires_at || '').replace(' ', 'T')) || (Date.now() + 10 * 60 * 1000));
    otpSession = { identifier: email, expiry, userData, timerInterval: null };

    // Close login modal, open OTP modal
    document.getElementById('login-modal').classList.remove('active');
    const otpModal = document.getElementById('otp-modal');
    otpModal?.removeAttribute('hidden');
    otpModal?.classList.add('active');
    document.getElementById('otp-email-display').textContent = email;
    document.getElementById('otp-input').value = '';
    document.getElementById('otp-input').focus();

    showOTPNotification(`OTP sent to ${email}: ${payload.otp}`);
    startOTPTimer();
}

function startOTPTimer() {
    if (otpSession.timerInterval) clearInterval(otpSession.timerInterval);
    const timerEl = document.getElementById('otp-timer');

    const renderRemainingTime = () => {
        const remaining = Math.max(0, Math.ceil((otpSession.expiry - Date.now()) / 1000));
        const m = Math.floor(remaining / 60).toString().padStart(2, '0');
        const s = (remaining % 60).toString().padStart(2, '0');
        if (timerEl) timerEl.textContent = remaining > 0 ? `OTP expires in ${m}:${s}` : 'OTP expired. Please resend.';
        if (remaining === 0) clearInterval(otpSession.timerInterval);
    };

    renderRemainingTime();
    otpSession.timerInterval = setInterval(renderRemainingTime, 1000);
}

function legacyVerifyOTP() {
    const entered = document.getElementById('otp-input')?.value.trim();
    if (!entered) { showNotification('Please enter the OTP', 'error'); return; }
    if (Date.now() > otpSession.expiry) { showNotification('OTP has expired. Please resend.', 'error'); return; }
    if (entered !== otpSession.code) { showNotification('Incorrect OTP. Try again.', 'error'); return; }

    // OTP correct — complete login
    clearInterval(otpSession.timerInterval);
    dismissOTPNotification();
    currentUser = otpSession.userData;
    sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(currentUser));
    document.getElementById('otp-modal').classList.remove('active');
    showNotification(`Welcome ${currentUser.name}!`, 'success');
    otpSession = { code: null, expiry: null, userData: null, timerInterval: null };
    showApp();
}

function legacyResendOTP() {
    if (!otpSession.userData) return;
    dismissOTPNotification();
    const emailEl = document.getElementById('otp-email-display');
    const email = emailEl ? emailEl.textContent : '';
    sendOTP(email, otpSession.userData);
}

function handleRegister() {
    const name = document.getElementById('register-name').value.trim();
    const email = document.getElementById('register-email').value.trim();
    const password = document.getElementById('register-password').value;
    const confirmPassword = document.getElementById('register-confirm-password').value;
    const phone = document.getElementById('register-phone').value.trim();
    const address = document.getElementById('register-address').value.trim();
    const profilePicInput = document.getElementById('register-profile-picture');

    if (password !== confirmPassword) {
        showNotification('Passwords do not match!', 'error');
        return;
    }

    if (password.length < 6) {
        showNotification('Password must be at least 6 characters', 'error');
        return;
    }

    const existingMember = members.find(m => m.email === email);
    if (existingMember) {
        showNotification('Email already registered. Please login.', 'error');
        return;
    }

    let profilePicture = null;
    if (profilePicInput.files && profilePicInput.files[0]) {
        const reader = new FileReader();
        reader.onload = function (e) {
            profilePicture = e.target.result;
            saveNewMember(name, email, password, phone, address, profilePicture);
        };
        reader.readAsDataURL(profilePicInput.files[0]);
    } else {
        saveNewMember(name, email, password, phone, address, null);
    }
}

function saveNewMember(name, email, password, phone, address, profilePicture) {
    const memberData = {
        id: Date.now().toString(),
        name,
        email,
        password,
        phone,
        address: address || '',
        profilePicture,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
    Database.members.add(memberData);
    members = Database.members.getAll();
    document.getElementById('register-modal').classList.remove('active');
    document.getElementById('register-form').reset();
    document.getElementById('register-profile-preview').innerHTML = '<div class="profile-picture-placeholder"><span>👤</span></div>';
    
    document.getElementById('login-modal').classList.add('active');
    showNotification('Registration successful! Please login with your credentials.', 'success');
}

// Book cover: use stored cover or generate placeholder with first letter
function getBookCoverUrl(book) {
    if (!book) return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280"><rect fill="#94a3b8" width="200" height="280"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="48" fill="white">?</text></svg>');
    if (book.coverImage) return book.coverImage;
    const letter = (book.title || 'B').charAt(0).toUpperCase();
    const colors = ['#4f46e5', '#059669', '#dc2626', '#d97706', '#7c3aed', '#0891b2', '#be185d', '#4d7c0f'];
    let hash = 0;
    const title = book.title || '';
    for (let i = 0; i < title.length; i++) hash = title.charCodeAt(i) + ((hash << 5) - hash);
    const bg = colors[Math.abs(hash) % colors.length];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="280" viewBox="0 0 200 280"><rect fill="${bg}" width="200" height="280"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Georgia, serif" font-size="72" fill="white">${letter}</text></svg>`;
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

// File upload handler for book covers
function handleBookCoverUpload(file) {
    return new Promise((resolve, reject) => {
        if (!file) {
            resolve(null);
            return;
        }
        
        // Validate file type
        const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        if (!validTypes.includes(file.type)) {
            reject(new Error('Please upload a valid image file (JPG, PNG, or WebP)'));
            return;
        }
        
        // Validate file size (max 5MB)
        const maxSize = 5 * 1024 * 1024;
        if (file.size > maxSize) {
            reject(new Error('File size must be less than 5MB'));
            return;
        }
        
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
    });
}

// Public Home Functions
function renderPublicBooks() {
    const grid = document.getElementById('public-books-grid');
    if (!grid) return;
    
    const searchTerm = document.getElementById('public-book-search')?.value.toLowerCase() || '';
    const categoryFilter = document.getElementById('public-category-filter')?.value || 'all';
    const statusFilter = document.getElementById('public-status-filter')?.value || 'all';
    
    let filteredBooks = books.filter(book => {
        const matchesSearch = !searchTerm ||
            book.title.toLowerCase().includes(searchTerm) ||
            book.author.toLowerCase().includes(searchTerm) ||
            book.isbn.toLowerCase().includes(searchTerm);
        
        const matchesCategory = categoryFilter === 'all' || book.category === categoryFilter;
        const matchesStatus = statusFilter === 'all' ||
            (statusFilter === 'available' && book.availableCopies > 0);
        
        return matchesSearch && matchesCategory && matchesStatus;
    });
    
    if (filteredBooks.length === 0) {
        grid.innerHTML = '<p class="empty-state">No books found matching your criteria</p>';
        return;
    }
    
    grid.innerHTML = filteredBooks.map(book => {
        const coverUrl = getBookCoverUrl(book);
        return `
        <div class="book-card">
            <div class="book-cover-wrapper">
                <img src="${coverUrl}" alt="Cover: ${book.title}" class="book-cover-img">
            </div>
            <div class="book-card-header">
                <h3 class="book-card-title">${book.title}</h3>
                <p class="book-card-author">by ${book.author}</p>
                <p class="book-card-isbn">ISBN: ${book.isbn}</p>
            </div>
            <div class="book-card-body">
                <span class="book-card-category">${book.category}</span>
                ${book.description ? `<p class="book-card-description">${book.description}</p>` : ''}
                ${book.year ? `<p style="font-size: 0.75rem; color: var(--text-secondary);">Published: ${book.year}</p>` : ''}
            </div>
            <div class="book-card-footer">
                <div class="book-card-stats">
                    <span>📚 ${book.copies} copies</span>
                    <span>✅ ${book.availableCopies} available</span>
                </div>
                <div class="book-card-actions">
                    ${book.availableCopies > 0 ?
                        `<span class="status-badge status-available">Available</span>` :
                        `<span class="status-badge status-borrowed">Unavailable</span>`
                    }
                </div>
            </div>
        </div>
    `;
    }).join('');
}

function setupPublicSearch() {
    const searchInput = document.getElementById('public-book-search');
    const categoryFilter = document.getElementById('public-category-filter');
    const statusFilter = document.getElementById('public-status-filter');
    
    if (searchInput) {
        searchInput.addEventListener('input', renderPublicBooks);
    }
    
    if (categoryFilter) {
        categoryFilter.addEventListener('change', renderPublicBooks);
    }
    
    if (statusFilter) {
        statusFilter.addEventListener('change', renderPublicBooks);
    }
}

function logout() {
    sessionStorage.removeItem(SESSION_USER_KEY);
    currentUser = { role: null, memberId: null, name: null };
    
    // Show public home page
    const publicHome = document.getElementById('public-home');
    const appContainer = document.getElementById('app-container');
    
    if (publicHome) publicHome.style.display = 'block';
    if (appContainer) appContainer.style.display = 'none';
    
    // Refresh public books display
    renderPublicBooks();
}

function initializeApp() {
    updateUserDisplay();
    setupMobileMenu();
    setupNavigation();
    setupModals();
    setupForms();
    setupSearch();
    setupRoleBasedAccess();
    loadDashboard();
    renderBooks();
    renderHomeBooks();
    renderMembers();
    renderTransactions();
    renderMyBooks();
    setupSelfProfile();
    
    // Set today's date as default for due date input
    const today = new Date().toISOString().split('T')[0];
    const dueDateInput = document.getElementById('transaction-due-date');
    if (dueDateInput) {
        dueDateInput.value = today;
    }
}

function setupSelfProfile() {
    const profileEl = document.getElementById('user-profile');
    const modal = document.getElementById('self-profile-modal');
    const form = document.getElementById('self-profile-form');
    const preview = document.getElementById('self-profile-preview');
    const fileInput = document.getElementById('self-profile-picture');

    if (!profileEl || !modal || !form || !preview || !fileInput) return;

    profileEl.addEventListener('click', () => {
        if (currentUser.role === 'member') openSelfProfileModal();
        else if (currentUser.role === 'librarian') openAdminProfileModal();
    });

    fileInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            preview.dataset.newImage = ev.target.result;
            preview.innerHTML = `<img src="${ev.target.result}" alt="Profile">`;
        };
        reader.readAsDataURL(file);
    });

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (currentUser.role !== 'member') return;

        const updates = {
            name: document.getElementById('self-name').value.trim(),
            email: document.getElementById('self-email').value.trim(),
            phone: document.getElementById('self-phone').value.trim(),
            address: document.getElementById('self-address').value.trim(),
            updatedAt: new Date().toISOString()
        };
        const newPhoto = preview.dataset.newImage;
        if (newPhoto) updates.profilePicture = newPhoto;
        else {
            const existing = Database.members.findById(currentUser.memberId);
            if (existing?.profilePicture) updates.profilePicture = existing.profilePicture;
        }

        Database.members.update(currentUser.memberId, updates);
        members = Database.members.getAll();

        currentUser.name = updates.name;
        sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(currentUser));
        updateUserDisplay();
        renderMemberProfileBanner();

        modal.classList.remove('active');
        renderMembers();
        showNotification('Profile updated!', 'success');
    });
}

function openSelfProfileModal() {
    if (currentUser.role !== 'member') return;
    const member = Database.members.findById(currentUser.memberId);
    if (!member) return;
    const modal = document.getElementById('self-profile-modal');
    const preview = document.getElementById('self-profile-preview');

    document.getElementById('self-name').value = member.name || '';
    document.getElementById('self-email').value = member.email || '';
    document.getElementById('self-phone').value = member.phone || '';
    document.getElementById('self-address').value = member.address || '';
    preview.dataset.newImage = '';
    preview.innerHTML = member.profilePicture
        ? `<img src="${member.profilePicture}" alt="${member.name}">`
        : `<div class="profile-picture-placeholder"><span>👤</span></div>`;
    modal.classList.add('active');
}

function openAdminProfileModal() {
    const modal = document.getElementById('admin-profile-modal');
    const preview = document.getElementById('admin-profile-preview');
    const adminProfile = JSON.parse(sessionStorage.getItem(SESSION_ADMIN_PROFILE_KEY) || '{}');

    document.getElementById('admin-display-name').value = adminProfile.name || currentUser.name || 'Librarian';
    preview.dataset.newImage = '';
    preview.innerHTML = adminProfile.profilePicture
        ? `<img src="${adminProfile.profilePicture}" alt="Admin">`
        : `<div class="profile-picture-placeholder"><span>👤</span></div>`;

    const fileInput = document.getElementById('admin-profile-picture');
    fileInput.onchange = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            preview.dataset.newImage = ev.target.result;
            preview.innerHTML = `<img src="${ev.target.result}" alt="Admin">`;
        };
        reader.readAsDataURL(file);
    };

    document.getElementById('admin-profile-form').onsubmit = (e) => {
        e.preventDefault();
        const newPhoto = preview.dataset.newImage;
        const updated = {
            name: document.getElementById('admin-display-name').value.trim(),
            profilePicture: newPhoto || JSON.parse(sessionStorage.getItem(SESSION_ADMIN_PROFILE_KEY) || '{}').profilePicture || null
        };
        sessionStorage.setItem(SESSION_ADMIN_PROFILE_KEY, JSON.stringify(updated));
        currentUser.name = updated.name;
        sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(currentUser));
        updateUserDisplay();
        renderAdminProfileBanner();
        modal.classList.remove('active');
        showNotification('Profile updated!', 'success');
    };

    modal.classList.add('active');
}

function renderAdminProfileBanner() {
    if (currentUser.role !== 'librarian') return;
    const adminProfile = JSON.parse(sessionStorage.getItem(SESSION_ADMIN_PROFILE_KEY) || '{}');
    const name = adminProfile.name || currentUser.name || 'Librarian';
    const photo = adminProfile.profilePicture || null;

    const imgEl = document.getElementById('admin-banner-img');
    const nameEl = document.getElementById('admin-banner-name');
    if (nameEl) nameEl.textContent = name;
    if (imgEl) {
        imgEl.innerHTML = photo
            ? `<img src="${photo}" alt="${name}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;">`
            : `<div class="banner-avatar-initials" style="background:${generateAvatarColor(name)};width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:50%;font-size:2rem;font-weight:700;color:white;">${getInitials(name)}</div>`;
    }
}

function renderMemberProfileBanner() {
    if (currentUser.role !== 'member') return;
    const member = Database.members.findById(currentUser.memberId);
    if (!member) return;

    const imgEl = document.getElementById('member-banner-img');
    const nameEl = document.getElementById('member-banner-name');
    const emailEl = document.getElementById('member-banner-email');
    const borrowedEl = document.getElementById('member-banner-borrowed');
    const returnedEl = document.getElementById('member-banner-returned');

    if (nameEl) nameEl.textContent = member.name;
    if (emailEl) emailEl.textContent = member.email;

    const myTrans = Database.transactions.getAll().filter(t => t.memberId === currentUser.memberId);
    if (borrowedEl) borrowedEl.textContent = myTrans.filter(t => t.status === 'borrowed').length;
    if (returnedEl) returnedEl.textContent = myTrans.filter(t => t.status === 'returned').length;

    if (imgEl) {
        imgEl.innerHTML = member.profilePicture
            ? `<img src="${member.profilePicture}" alt="${member.name}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;">`
            : `<div class="banner-avatar-initials" style="background:${generateAvatarColor(member.name)};width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:50%;font-size:2rem;font-weight:700;color:white;">${getInitials(member.name)}</div>`;
    }
}

// Mobile Menu Toggle
function setupMobileMenu() {
    const toggle = document.getElementById('mobile-menu-toggle');
    const sidebar = document.getElementById('sidebar');
    
    if (toggle && sidebar) {
        toggle.addEventListener('click', () => {
            sidebar.classList.toggle('active');
            toggle.classList.toggle('active');
        });
        
        // Close sidebar when clicking outside on mobile
        document.addEventListener('click', (e) => {
            if (window.innerWidth <= 768) {
                if (!sidebar.contains(e.target) && !toggle.contains(e.target)) {
                    sidebar.classList.remove('active');
                    toggle.classList.remove('active');
                }
            }
        });
        
        // Close sidebar when clicking nav items on mobile
        const navItems = document.querySelectorAll('.nav-item');
        navItems.forEach(item => {
            item.addEventListener('click', () => {
                if (window.innerWidth <= 768) {
                    sidebar.classList.remove('active');
                    toggle.classList.remove('active');
                }
            });
        });
    }
}

// Profile Picture Helper Functions
function getInitials(name) {
    if (!name) return '?';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
}

function generateAvatarColor(name) {
    const colors = [
        'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
        'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
        'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
        'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
        'linear-gradient(135deg, #30cfd0 0%, #330867 100%)',
        'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
        'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)'
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
        hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
}

function updateUserDisplay() {
    const userNameEl = document.getElementById('current-user-name');
    const userRoleEl = document.getElementById('current-user-role');
    const userAvatarEl = document.getElementById('user-avatar');
    
    if (userNameEl) userNameEl.textContent = currentUser.name || 'Guest';
    if (userRoleEl) userRoleEl.textContent = `(${currentUser.role || 'Guest'})`;
    
    if (userAvatarEl) {
        const name = currentUser.name || 'Guest';
        // Show profile photo if available
        let photo = null;
        if (currentUser.role === 'member' && currentUser.memberId) {
            const member = Database.members.findById(currentUser.memberId);
            photo = member?.profilePicture || null;
        } else if (currentUser.role === 'librarian') {
            const adminProfile = JSON.parse(sessionStorage.getItem(SESSION_ADMIN_PROFILE_KEY) || '{}');
            photo = adminProfile.profilePicture || null;
        }
        if (photo) {
            userAvatarEl.innerHTML = `<img src="${photo}" alt="${name}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;">`;
            userAvatarEl.style.background = 'none';
        } else {
            userAvatarEl.innerHTML = '';
            userAvatarEl.textContent = getInitials(name);
            userAvatarEl.style.background = generateAvatarColor(name);
        }
    }
}

function setupRoleBasedAccess() {
    const navItems = document.querySelectorAll('.nav-item[data-role]');
    const actionButtons = document.querySelectorAll('[data-role]');
    const librarianPanel = document.getElementById('librarian-actions');
    
    navItems.forEach(item => {
        const requiredRole = item.getAttribute('data-role');
        if (currentUser.role !== requiredRole) {
            item.style.display = 'none';
        } else {
            item.style.display = 'flex';
        }
    });
    
    actionButtons.forEach(btn => {
        const requiredRole = btn.getAttribute('data-role');
        if (requiredRole && currentUser.role !== requiredRole) {
            btn.style.display = 'none';
        } else if (requiredRole && currentUser.role === requiredRole) {
            btn.style.display = 'flex';
        }
    });
    
    // Show/hide librarian actions panel
    if (librarianPanel) {
        if (currentUser.role === 'librarian') {
            librarianPanel.style.display = 'block';
        } else {
            librarianPanel.style.display = 'none';
        }
    }
}

// Navigation
function setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.content-section');
    
    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const targetSection = item.getAttribute('data-section');
            
            // Update active nav item
            navItems.forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');
            
            // Show target section
            sections.forEach(section => section.classList.remove('active'));
            const targetEl = document.getElementById(targetSection);
            if (targetEl) {
                targetEl.classList.add('active');
            }
            
            // Update page title
            updatePageTitle(targetSection);
            
            // Refresh section data
            refreshSection(targetSection);
        });
    });
    
    // Logout button
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', logout);
    }
}

function refreshSection(section) {
    switch(section) {
        case 'home':
            renderHomeBooks();
            break;
        case 'dashboard':
            loadDashboard();
            break;
        case 'books':
            renderBooks();
            break;
        case 'members':
            renderMembers();
            break;
        case 'transactions':
            renderTransactions();
            break;
        case 'my-books':
            renderMyBooks();
            break;
        case 'reports':
            generateReports();
            break;
    }
}

function generateReports() {
    if (currentUser.role !== 'librarian') return;

    const allTransactions = transactions;
    const allBooks = books;
    const allMembers = members;

    const borrows = allTransactions.filter(t => t.type === 'borrow');
    const returned = allTransactions.filter(t => t.status === 'returned');
    const active = allTransactions.filter(t => t.status === 'borrowed');

    document.getElementById('report-total-borrows').textContent = borrows.length;
    document.getElementById('report-total-returns').textContent = returned.length;
    document.getElementById('report-active-borrows').textContent = active.length;

    // Most borrowed books
    const bookCount = {};
    borrows.forEach(t => { bookCount[t.bookId] = (bookCount[t.bookId] || 0) + 1; });
    const sortedBooks = Object.entries(bookCount).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const maxBook = sortedBooks[0]?.[1] || 1;
    const mostBorrowedEl = document.getElementById('most-borrowed-list');
    mostBorrowedEl.innerHTML = sortedBooks.length === 0 ? '<p class="empty-state">No borrow data yet</p>' :
        sortedBooks.map(([bookId, count]) => {
            const book = allBooks.find(b => b.id === bookId);
            const pct = Math.round((count / maxBook) * 100);
            return `<div class="report-row">
                <div class="report-row-info">
                    <span class="report-row-title">${book ? book.title : 'Unknown'}</span>
                    <span class="report-row-sub">${book ? book.author : ''}</span>
                </div>
                <div class="report-bar-wrap"><div class="report-bar" style="width:${pct}%"></div></div>
                <span class="report-count">${count} borrow${count > 1 ? 's' : ''}</span>
            </div>`;
        }).join('');

    // Most active members
    const memberCount = {};
    borrows.forEach(t => { memberCount[t.memberId] = (memberCount[t.memberId] || 0) + 1; });
    const sortedMembers = Object.entries(memberCount).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const maxMember = sortedMembers[0]?.[1] || 1;
    const activeMembersEl = document.getElementById('active-members-list');
    activeMembersEl.innerHTML = sortedMembers.length === 0 ? '<p class="empty-state">No member activity yet</p>' :
        sortedMembers.map(([memberId, count]) => {
            const member = allMembers.find(m => m.id === memberId);
            const pct = Math.round((count / maxMember) * 100);
            return `<div class="report-row">
                <div class="report-row-info">
                    <span class="report-row-title">${member ? member.name : 'Unknown'}</span>
                    <span class="report-row-sub">${member ? member.email : ''}</span>
                </div>
                <div class="report-bar-wrap"><div class="report-bar report-bar-green" style="width:${pct}%"></div></div>
                <span class="report-count">${count} borrow${count > 1 ? 's' : ''}</span>
            </div>`;
        }).join('');

    // Borrows by category
    const catCount = {};
    borrows.forEach(t => {
        const book = allBooks.find(b => b.id === t.bookId);
        if (book) catCount[book.category] = (catCount[book.category] || 0) + 1;
    });
    const sortedCats = Object.entries(catCount).sort((a, b) => b[1] - a[1]);
    const maxCat = sortedCats[0]?.[1] || 1;
    const catEl = document.getElementById('category-borrows-list');
    catEl.innerHTML = sortedCats.length === 0 ? '<p class="empty-state">No category data yet</p>' :
        sortedCats.map(([cat, count]) => {
            const pct = Math.round((count / maxCat) * 100);
            return `<div class="report-row">
                <div class="report-row-info"><span class="report-row-title">${cat}</span></div>
                <div class="report-bar-wrap"><div class="report-bar report-bar-purple" style="width:${pct}%"></div></div>
                <span class="report-count">${count} borrow${count > 1 ? 's' : ''}</span>
            </div>`;
        }).join('');

    // Recent borrow history
    const recent = borrows.slice().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 10);
    const historyEl = document.getElementById('borrow-history-list');
    historyEl.innerHTML = recent.length === 0 ? '<p class="empty-state">No borrow history yet</p>' :
        recent.map(t => {
            const book = allBooks.find(b => b.id === t.bookId);
            const member = allMembers.find(m => m.id === t.memberId);
            const statusClass = t.status === 'returned' ? 'status-returned' : 'status-borrowed';
            return `<div class="report-history-row">
                <div>
                    <span class="report-row-title">${book ? book.title : 'Unknown'}</span>
                    <span class="report-row-sub">by ${member ? member.name : 'Unknown'} &bull; ${t.date}</span>
                </div>
                <span class="status-badge ${statusClass}">${t.status === 'returned' ? 'Returned' : 'Borrowed'}</span>
            </div>`;
        }).join('');
}

function updatePageTitle(section) {
    const titles = {
        home: 'Browse Books',
        dashboard: 'Dashboard',
        books: 'Book Management',
        members: 'Member Management',
        transactions: 'Transaction Management',
        'my-books': 'My Books',
        reports: 'Reports & Analytics'
    };
    
    const subtitles = {
        home: 'Discover our collection',
        dashboard: currentUser.role === 'librarian' ? 'Library Overview' : 'Welcome',
        books: 'Manage your book collection',
        members: 'Manage library members',
        transactions: 'Track book borrowings and returns',
        'my-books': 'Your borrowed books',
        reports: 'View library statistics and analytics'
    };
    
    const titleEl = document.getElementById('page-title');
    const subtitleEl = document.getElementById('page-subtitle');
    
    if (titleEl) titleEl.textContent = titles[section] || 'Dashboard';
    if (subtitleEl) subtitleEl.textContent = subtitles[section] || '';
}

// Modals
function setupModals() {
    const modals = document.querySelectorAll('.modal');
    const closeButtons = document.querySelectorAll('.close-modal');
    
    closeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            modals.forEach(modal => modal.classList.remove('active'));
        });
    });
    
    window.addEventListener('click', (e) => {
        modals.forEach(modal => {
            if (e.target === modal) {
                modal.classList.remove('active');
            }
        });
    });
    
    // Setup login modal close
    const loginModal = document.getElementById('login-modal');
    if (loginModal) {
        loginModal.addEventListener('click', (e) => {
            if (e.target === loginModal) {
                loginModal.classList.remove('active');
            }
        });
    }
}

// Forms
function setupForms() {
    // Dashboard action buttons
    const dashboardAddBookBtn = document.getElementById('dashboard-add-book-btn');
    const dashboardUpdateBookBtn = document.getElementById('dashboard-update-book-btn');
    const dashboardDeleteBookBtn = document.getElementById('dashboard-delete-book-btn');
    const dashboardAddMemberBtn = document.getElementById('dashboard-add-member-btn');
    
    if (dashboardAddBookBtn) {
        dashboardAddBookBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                openBookModal();
            }
        });
    }
    
    if (dashboardUpdateBookBtn) {
        dashboardUpdateBookBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                const bookId = prompt('Enter Book ID to update:');
                if (bookId) {
                    openBookModal(bookId);
                }
            }
        });
    }
    
    if (dashboardDeleteBookBtn) {
        dashboardDeleteBookBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                const bookId = prompt('Enter Book ID to delete:');
                if (bookId) {
                    deleteBook(bookId);
                }
            }
        });
    }
    
    if (dashboardAddMemberBtn) {
        dashboardAddMemberBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                openMemberModal();
            }
        });
    }
    
    // Book cover upload preview
    const bookCoverInput = document.getElementById('book-cover-upload');
    if (bookCoverInput) {
        bookCoverInput.addEventListener('change', async function(e) {
            const file = e.target.files[0];
            const preview = document.getElementById('book-cover-preview');
            if (file && preview) {
                try {
                    const imageData = await handleBookCoverUpload(file);
                    preview.innerHTML = `<img src="${imageData}" alt="Book Cover">`;
                } catch (error) {
                    alert(error.message);
                    e.target.value = '';
                }
            }
        });
    }
    
    // Book form
    const addBookBtn = document.getElementById('add-book-btn');
    const updateBookBtn = document.getElementById('update-book-btn');
    const deleteBookBtn = document.getElementById('delete-book-btn');
    
    if (addBookBtn) {
        addBookBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                openBookModal();
            }
        });
    }
    
    if (updateBookBtn) {
        updateBookBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                const bookId = prompt('Enter Book ID to update:');
                if (bookId) {
                    openBookModal(bookId);
                }
            }
        });
    }
    
    if (deleteBookBtn) {
        deleteBookBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                const bookId = prompt('Enter Book ID to delete:');
                if (bookId) {
                    deleteBook(bookId);
                }
            }
        });
    }
    
    const bookForm = document.getElementById('book-form');
    if (bookForm) {
        bookForm.addEventListener('submit', (e) => {
            e.preventDefault();
            saveBook();
        });
    }
    
    // Member form
    const addMemberBtn = document.getElementById('add-member-btn');
    if (addMemberBtn) {
        addMemberBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                openMemberModal();
            }
        });
    }
    
    const memberForm = document.getElementById('member-form');
    if (memberForm) {
        memberForm.addEventListener('submit', (e) => {
            e.preventDefault();
            saveMember();
        });
    }
    
    // Transaction forms
    const borrowBtn = document.getElementById('borrow-btn');
    if (borrowBtn) {
        borrowBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                openTransactionModal('borrow');
            }
        });
    }
    
    const returnBtn = document.getElementById('return-btn');
    if (returnBtn) {
        returnBtn.addEventListener('click', () => {
            if (currentUser.role === 'librarian') {
                openTransactionModal('return');
            }
        });
    }
    
    const transactionForm = document.getElementById('transaction-form');
    if (transactionForm) {
        transactionForm.addEventListener('submit', (e) => {
            e.preventDefault();
            processTransaction();
        });
    }
    
    // Member actions
    document.getElementById('member-borrow-book-btn')?.addEventListener('click', () => {
        if (currentUser.role === 'member') openTransactionModal('borrow', currentUser.memberId);
    });
    document.getElementById('member-return-book-btn')?.addEventListener('click', () => {
        if (currentUser.role === 'member') openTransactionModal('return', currentUser.memberId);
    });
    document.getElementById('member-add-comment-btn')?.addEventListener('click', () => {
        if (currentUser.role === 'member') openCommentModal();
    });
    document.getElementById('comment-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        submitComment();
    });
}

// Public Home - Book Browsing
function renderHomeBooks() {
    const grid = document.getElementById('home-books-grid');
    if (!grid) return;
    
    const searchTerm = document.getElementById('home-book-search')?.value.toLowerCase() || '';
    const categoryFilter = document.getElementById('home-category-filter')?.value || 'all';
    const statusFilter = document.getElementById('home-status-filter')?.value || 'all';
    
    let filteredBooks = books.filter(book => {
        const matchesSearch = !searchTerm ||
            book.title.toLowerCase().includes(searchTerm) ||
            book.author.toLowerCase().includes(searchTerm) ||
            book.isbn.toLowerCase().includes(searchTerm);
        
        const matchesCategory = categoryFilter === 'all' || book.category === categoryFilter;
        const matchesStatus = statusFilter === 'all' || 
            (statusFilter === 'available' && book.availableCopies > 0);
        
        return matchesSearch && matchesCategory && matchesStatus;
    });
    
    if (filteredBooks.length === 0) {
        grid.innerHTML = '<p class="empty-state">No books found matching your criteria</p>';
        return;
    }
    
    grid.innerHTML = filteredBooks.map(book => `
        <div class="book-card">
            <div class="book-card-header">
                <h3 class="book-card-title">${book.title}</h3>
                <p class="book-card-author">by ${book.author}</p>
                <p class="book-card-isbn">ISBN: ${book.isbn}</p>
            </div>
            <div class="book-card-body">
                <span class="book-card-category">${book.category}</span>
                ${book.description ? `<p class="book-card-description">${book.description}</p>` : ''}
                ${book.year ? `<p style="font-size: 0.75rem; color: var(--text-secondary);">Published: ${book.year}</p>` : ''}
            </div>
            <div class="book-card-footer">
                <div class="book-card-stats">
                    <span>📚 ${book.copies} copies</span>
                    <span>✅ ${book.availableCopies} available</span>
                </div>
                <div class="book-card-actions">
                    ${book.availableCopies > 0 ? 
                        `<span class="status-badge status-available">Available</span>` :
                        `<span class="status-badge status-borrowed">Unavailable</span>`
                    }
                </div>
            </div>
        </div>
    `).join('');
}

// Book Management
function openBookModal(bookId = null) {
    if (currentUser.role !== 'librarian') return;
    
    const modal = document.getElementById('book-modal');
    const form = document.getElementById('book-form');
    const title = document.getElementById('book-modal-title');
    const coverPreview = document.getElementById('book-cover-preview');
    const coverInput = document.getElementById('book-cover-upload');
    
    if (bookId) {
        const book = books.find(b => b.id === bookId);
        if (book) {
            title.textContent = 'Update Book';
            document.getElementById('book-isbn').value = book.isbn;
            document.getElementById('book-title').value = book.title;
            document.getElementById('book-author').value = book.author;
            document.getElementById('book-category').value = book.category;
            document.getElementById('book-year').value = book.year || '';
            document.getElementById('book-copies').value = book.copies || 1;
            document.getElementById('book-description').value = book.description || '';
            form.dataset.bookId = bookId;
            
            // Display existing cover
            if (book.coverImage) {
                coverPreview.innerHTML = `<img src="${book.coverImage}" alt="Book Cover">`;
            } else {
                coverPreview.innerHTML = '<div class="cover-placeholder">📚<p>No cover uploaded</p></div>';
            }
        }
    } else {
        title.textContent = 'Add New Book';
        form.reset();
        coverPreview.innerHTML = '<div class="cover-placeholder">📚<p>Upload book cover</p></div>';
        coverInput.value = '';
        delete form.dataset.bookId;
    }
    
    modal.classList.add('active');
}

async function saveBook() {
    if (currentUser.role !== 'librarian') return;
    
    const form = document.getElementById('book-form');
    const bookId = form.dataset.bookId;
    const coverInput = document.getElementById('book-cover-upload');
    const saveBtn = document.getElementById('save-book-btn');
    
    // Disable button during save
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
    
    try {
        const bookData = {
            isbn: document.getElementById('book-isbn').value.trim(),
            title: document.getElementById('book-title').value.trim(),
            author: document.getElementById('book-author').value.trim(),
            category: document.getElementById('book-category').value,
            year: document.getElementById('book-year').value || null,
            copies: parseInt(document.getElementById('book-copies').value) || 1,
            description: document.getElementById('book-description').value.trim() || '',
            updatedAt: new Date().toISOString()
        };
        
        // Handle cover image upload
        if (coverInput.files && coverInput.files[0]) {
            try {
                bookData.coverImage = await handleBookCoverUpload(coverInput.files[0]);
            } catch (error) {
                alert(error.message);
                saveBtn.disabled = false;
                saveBtn.textContent = 'Save Book';
                return;
            }
        } else if (bookId) {
            // Keep existing cover when updating
            const existingBook = Database.books.findById(bookId);
            if (existingBook && existingBook.coverImage) {
                bookData.coverImage = existingBook.coverImage;
            }
        }
        
        if (bookId) {
            // Update existing book
            const oldBook = Database.books.findById(bookId);
            if (oldBook) {
                const borrowedCopies = oldBook.copies - oldBook.availableCopies;
                bookData.availableCopies = Math.max(0, bookData.copies - borrowedCopies);
                bookData.id = bookId;
                bookData.createdAt = oldBook.createdAt || new Date().toISOString();
                Database.books.update(bookId, bookData);
            }
        } else {
            // Add new book
            bookData.id = Date.now().toString();
            bookData.availableCopies = bookData.copies;
            bookData.createdAt = new Date().toISOString();
            Database.books.add(bookData);
        }
        
        books = Database.books.getAll();
        document.getElementById('book-modal').classList.remove('active');
        
        // Show success message
        showNotification(bookId ? 'Book updated successfully!' : 'Book added successfully!', 'success');
        
        // Refresh all views
        renderBooks();
        renderHomeBooks();
        renderPublicBooks();
        loadDashboard();
        
    } catch (error) {
        alert('Error saving book: ' + error.message);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Book';
    }
}

function deleteBook(bookId) {
    if (currentUser.role !== 'librarian') return;
    
    const book = Database.books.findById(bookId);
    if (!book) {
        alert('Book not found!');
        return;
    }
    
    if (confirm(`Are you sure you want to delete "${book.title}"? This action cannot be undone.`)) {
        // Check if book is currently borrowed
        const isBorrowed = transactions.some(t => t.bookId === bookId && t.status === 'borrowed');
        if (isBorrowed) {
            alert('Cannot delete book that is currently borrowed. Please return all copies first.');
            return;
        }
        
        // Delete using Database
        Database.books.delete(bookId);
        // Remove related transactions
        const filteredTransactions = transactions.filter(t => t.bookId !== bookId);
        Database.transactions.save(filteredTransactions);
        
        books = Database.books.getAll();
        transactions = Database.transactions.getAll();
        
        // Show success message
        showNotification('Book deleted successfully!', 'success');
        
        // Refresh all views
        renderBooks();
        renderHomeBooks();
        renderPublicBooks();
        loadDashboard();
    }
}

function renderBooks() {
    const tbody = document.getElementById('books-table-body');
    if (!tbody) return;
    
    const searchTerm = document.getElementById('book-search')?.value.toLowerCase() || '';
    const filter = document.getElementById('book-filter')?.value || 'all';
    
    let filteredBooks = books.filter(book => {
        const matchesSearch = !searchTerm ||
            book.title.toLowerCase().includes(searchTerm) ||
            book.author.toLowerCase().includes(searchTerm) ||
            book.isbn.toLowerCase().includes(searchTerm);
        
        const matchesFilter = filter === 'all' ||
            (filter === 'available' && book.availableCopies > 0) ||
            (filter === 'borrowed' && book.availableCopies === 0);
        
        return matchesSearch && matchesFilter;
    });
    
    if (filteredBooks.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No books found</td></tr>';
        return;
    }
    
    const canEdit = currentUser.role === 'librarian';
    
    tbody.innerHTML = filteredBooks.map(book => `
        <tr>
            <td>${book.isbn}</td>
            <td><strong>${book.title}</strong></td>
            <td>${book.author}</td>
            <td>${book.category}</td>
            <td>${book.copies}</td>
            <td>${book.availableCopies}</td>
            <td>
                <span class="status-badge ${book.availableCopies > 0 ? 'status-available' : 'status-borrowed'}">
                    ${book.availableCopies > 0 ? 'Available' : 'Borrowed'}
                </span>
            </td>
            <td>
                ${canEdit ? `
                    <button class="btn btn-sm btn-primary" onclick="openBookModal('${book.id}')" title="Update Book">
                        ✏️ Update
                    </button>
                    <button class="btn btn-sm btn-danger" onclick="deleteBook('${book.id}')" title="Delete Book">
                        🗑️ Delete
                    </button>
                ` : '-'}
            </td>
        </tr>
    `).join('');
}

// Member Management
function openMemberModal(memberId = null) {
    if (currentUser.role !== 'librarian') return;
    
    const modal = document.getElementById('member-modal');
    const form = document.getElementById('member-form');
    const title = document.getElementById('member-modal-title');
    const profilePreview = document.getElementById('member-profile-preview');
    const profilePicInput = document.getElementById('member-profile-picture');
    
    if (memberId) {
        const member = members.find(item => item.id === String(memberId));
        if (member) {
            title.textContent = 'Update Member';
            document.getElementById('member-name').value = member.name;
            document.getElementById('member-email').value = member.email;
            document.getElementById('member-phone').value = member.phone;
            document.getElementById('member-address').value = member.address || '';
            form.dataset.memberId = memberId;
            
            // Display profile picture
            if (member.profilePicture) {
                profilePreview.innerHTML = `<img src="${member.profilePicture}" alt="${member.name}">`;
            } else {
                profilePreview.innerHTML = `<div class="profile-picture-placeholder">${getInitials(member.name)}</div>`;
            }
        }
    } else {
        title.textContent = 'Add New Member';
        form.reset();
        profilePreview.innerHTML = '<div class="profile-picture-placeholder"><span>👤</span></div>';
        profilePicInput.value = '';
        delete form.dataset.memberId;
    }
    
    // Handle profile picture preview
    profilePicInput.addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = function(e) {
                profilePreview.innerHTML = `<img src="${e.target.result}" alt="Profile">`;
            };
            reader.readAsDataURL(file);
        }
    });
    
    modal.classList.add('active');
}

function saveMember() {
    if (currentUser.role !== 'librarian') return;
    
    const form = document.getElementById('member-form');
    const memberId = form.dataset.memberId;
    const profilePicInput = document.getElementById('member-profile-picture');
    const profilePreview = document.getElementById('member-profile-preview');
    
    // Handle profile picture
    let profilePicture = null;
    if (profilePicInput.files && profilePicInput.files[0]) {
        const file = profilePicInput.files[0];
        const reader = new FileReader();
        reader.onload = function(e) {
            profilePicture = e.target.result;
            // Save member after image loads
            saveMemberData(memberId, profilePicture);
        };
        reader.readAsDataURL(file);
        return; // Wait for image to load
    } else if (memberId) {
        // Keep existing profile picture when updating
        const existingMember = Database.members.findById(memberId);
        profilePicture = existingMember?.profilePicture || null;
    }
    
    saveMemberData(memberId, profilePicture);
}

function saveMemberData(memberId, profilePicture) {
    const memberData = {
        name: document.getElementById('member-name').value.trim(),
        email: document.getElementById('member-email').value.trim(),
        phone: document.getElementById('member-phone').value.trim(),
        address: document.getElementById('member-address').value.trim(),
        profilePicture: profilePicture,
        updatedAt: new Date().toISOString()
    };
    
    if (memberId) {
        // Update existing member using Database
        const existingMember = Database.members.findById(memberId);
        memberData.id = memberId;
        memberData.createdAt = existingMember?.createdAt || new Date().toISOString();
        if (!profilePicture && existingMember?.profilePicture) {
            memberData.profilePicture = existingMember.profilePicture;
        }
        Database.members.update(memberId, memberData);
    } else {
        // Add new member using Database
        memberData.id = Date.now().toString();
        memberData.createdAt = new Date().toISOString();
        Database.members.add(memberData);
    }
    
    members = Database.members.getAll();
    document.getElementById('member-modal').classList.remove('active');
    renderMembers();
    loadDashboard();
    populateMemberSelect();
}

function deleteMember(memberId) {
    if (currentUser.role !== 'librarian') return;
    
    // Check if member has borrowed books
    const hasBorrowedBooks = transactions.some(t => t.memberId === memberId && t.status === 'borrowed');
    if (hasBorrowedBooks) {
        alert('Cannot delete member with active borrowings. Please return all books first.');
        return;
    }
    
    if (confirm('Are you sure you want to delete this member?')) {
        // Delete using Database
        Database.members.delete(memberId);
        // Remove related transactions
        const filteredTransactions = transactions.filter(t => t.memberId !== memberId);
        Database.transactions.save(filteredTransactions);
        
        members = Database.members.getAll();
        transactions = Database.transactions.getAll();
        renderMembers();
        loadDashboard();
        populateMemberSelect();
    }
}

function renderMembers() {
    const tbody = document.getElementById('members-table-body');
    if (!tbody) return;
    
    const searchTerm = document.getElementById('member-search')?.value.toLowerCase() || '';
    
    let filteredMembers = members.filter(member => {
        return !searchTerm ||
            member.name.toLowerCase().includes(searchTerm) ||
            member.email.toLowerCase().includes(searchTerm) ||
            member.id.toLowerCase().includes(searchTerm);
    });
    
    if (filteredMembers.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No members found</td></tr>';
        return;
    }
    
    const canEdit = currentUser.role === 'librarian';
    
    tbody.innerHTML = filteredMembers.map(member => {
        const borrowedCount = transactions.filter(t =>
            t.memberId === member.id && t.status === 'borrowed'
        ).length;
        
        const profilePic = member.profilePicture 
            ? `<img src="${member.profilePicture}" alt="${member.name}" class="member-profile-picture">`
            : `<div class="member-profile-picture initials" style="background: ${generateAvatarColor(member.name)}">${getInitials(member.name)}</div>`;
        
        return `
            <tr>
                <td>${profilePic}</td>
                <td>${member.id}</td>
                <td><strong>${member.name}</strong></td>
                <td>${member.email}</td>
                <td>${member.phone}</td>
                <td>${borrowedCount}</td>
                <td>
                    ${canEdit ? `
                        <button class="btn btn-sm btn-primary" onclick="openMemberModal('${member.id}')">Edit</button>
                        <button class="btn btn-sm btn-danger" onclick="deleteMember('${member.id}')">Delete</button>
                    ` : '-'}
                </td>
            </tr>
        `;
    }).join('');
}

// Transaction Management
function openTransactionModal(type, forMemberId = null) {
    const isMemberSelf = forMemberId && currentUser.role === 'member';
    if (!isMemberSelf && currentUser.role !== 'librarian') return;
    
    const modal = document.getElementById('transaction-modal');
    const title = document.getElementById('transaction-modal-title');
    const submitBtn = document.getElementById('transaction-submit-btn');
    const form = document.getElementById('transaction-form');
    const memberSelect = document.getElementById('transaction-member');
    const memberGroup = memberSelect ? memberSelect.closest('.form-group') : null;
    const dueDateGroup = document.getElementById('transaction-due-date')?.closest('.form-group');
    
    title.textContent = type === 'borrow' ? 'Borrow Book' : 'Return Book';
    submitBtn.textContent = type === 'borrow' ? 'Borrow' : 'Return';
    form.dataset.transactionType = type;
    form.dataset.memberId = forMemberId || '';
    
    if (memberGroup) memberGroup.style.display = isMemberSelf ? 'none' : 'block';
    if (dueDateGroup) dueDateGroup.style.display = type === 'borrow' ? 'block' : 'none';
    
    const bookSelect = document.getElementById('transaction-book');
    
    if (type === 'borrow') {
        const availableBooks = books.filter(b => b.availableCopies > 0);
        if (availableBooks.length === 0) {
            showNotification('No books available to borrow', 'error');
            return;
        }
        bookSelect.innerHTML = '<option value="">Select a book</option>' +
            availableBooks.map(book =>
                `<option value="${book.id}">${book.title} by ${book.author} (${book.availableCopies} available)</option>`
            ).join('');
        
        if (!isMemberSelf) {
            memberSelect.innerHTML = '<option value="">Select a member</option>' +
                members.map(m => `<option value="${m.id}">${m.name} (${m.email})</option>`).join('');
        }
    } else {
        let borrowedTransactions = transactions.filter(t => t.status === 'borrowed');
        if (isMemberSelf) borrowedTransactions = borrowedTransactions.filter(t => t.memberId === currentUser.memberId);
        
        if (borrowedTransactions.length === 0) {
            showNotification(isMemberSelf ? 'You have no books to return' : 'No borrowed books to return', 'info');
            return;
        }
        
        bookSelect.innerHTML = '<option value="">Select a book to return</option>';
        borrowedTransactions.forEach(trans => {
            const book = books.find(b => b.id === trans.bookId);
            const member = members.find(m => m.id === trans.memberId);
            if (book && (member || isMemberSelf)) {
                const dueDate = trans.dueDate ? ` (Due: ${trans.dueDate})` : '';
                bookSelect.innerHTML += `<option value="${trans.id}">${book.title}${isMemberSelf ? dueDate : ' - ' + (member ? member.name : '') + dueDate}</option>`;
            }
        });
    }
    
    const dueEl = document.getElementById('transaction-due-date');
    if (dueEl && type === 'borrow') {
        const today = new Date();
        today.setDate(today.getDate() + 14);
        dueEl.value = today.toISOString().split('T')[0];
    }
    modal.classList.add('active');
}

function processTransaction() {
    const form = document.getElementById('transaction-form');
    const type = form.dataset.transactionType;
    const bookSelect = document.getElementById('transaction-book');
    const memberSelect = document.getElementById('transaction-member');
    const dueDateInput = document.getElementById('transaction-due-date');
    const forMemberId = form.dataset.memberId || null;
    
    const isMemberSelf = forMemberId && currentUser.role === 'member';
    if (!isMemberSelf && currentUser.role !== 'librarian') {
        showNotification('Unauthorized action', 'error');
        return;
    }
    
    if (type === 'borrow') {
        const bookId = bookSelect.value;
        const memberId = forMemberId || (memberSelect ? memberSelect.value : null);
        const dueDate = dueDateInput ? dueDateInput.value : null;
        
        if (!bookId) {
            showNotification('Please select a book', 'error');
            return;
        }
        
        if (!memberId) {
            showNotification('Please select a member', 'error');
            return;
        }
        
        if (!dueDate) {
            showNotification('Please select a due date', 'error');
            return;
        }
        
        const book = books.find(b => b.id === bookId);
        if (!book) {
            showNotification('Book not found', 'error');
            return;
        }
        
        if (book.availableCopies <= 0) {
            showNotification('Book is not available', 'error');
            return;
        }
        
        // Create transaction
        const transaction = {
            id: Date.now().toString(),
            bookId: bookId,
            memberId: memberId,
            type: 'borrow',
            date: new Date().toISOString().split('T')[0],
            dueDate: dueDate,
            status: 'borrowed'
        };
        
        // Save to database
        Database.transactions.add(transaction);
        Database.books.update(bookId, { 
            availableCopies: book.availableCopies - 1,
            updatedAt: new Date().toISOString()
        });
        
        // Refresh data
        transactions = Database.transactions.getAll();
        books = Database.books.getAll();
        
        // Close modal
        document.getElementById('transaction-modal').classList.remove('active');
        
        // Show success message
        showNotification(`Successfully borrowed "${book.title}"! Due date: ${dueDate}`, 'success');
        
        // Refresh all views
        renderTransactions();
        renderBooks();
        renderHomeBooks();
        renderPublicBooks();
        renderMyBooks();
        loadDashboard();
        
    } else if (type === 'return') {
        const transactionId = bookSelect.value;
        
        if (!transactionId) {
            showNotification('Please select a book to return', 'error');
            return;
        }
        
        const transaction = transactions.find(t => t.id === transactionId);
        if (!transaction) {
            showNotification('Transaction not found', 'error');
            return;
        }
        
        if (isMemberSelf && transaction.memberId !== currentUser.memberId) {
            showNotification('You can only return your own borrowings', 'error');
            return;
        }
        
        const book = Database.books.findById(transaction.bookId);
        
        // Update transaction status
        Database.transactions.update(transactionId, {
            status: 'returned',
            returnDate: new Date().toISOString().split('T')[0],
            updatedAt: new Date().toISOString()
        });
        
        // Update book availability
        if (book) {
            Database.books.update(transaction.bookId, {
                availableCopies: book.availableCopies + 1,
                updatedAt: new Date().toISOString()
            });
        }
        
        // Refresh data
        transactions = Database.transactions.getAll();
        books = Database.books.getAll();
        
        // Close modal
        document.getElementById('transaction-modal').classList.remove('active');
        
        // Show success message
        showNotification(`Successfully returned "${book ? book.title : 'book'}"!`, 'success');
        
        // Refresh all views
        renderTransactions();
        renderBooks();
        renderHomeBooks();
        renderPublicBooks();
        renderMyBooks();
        loadDashboard();
    }
}

function openCommentModal(bookId = null) {
    if (currentUser.role !== 'member') return;
    const modal = document.getElementById('comment-modal');
    const select = document.getElementById('comment-book');
    select.innerHTML = '<option value="">Select a book</option>';
    books.forEach(book => {
        select.innerHTML += `<option value="${book.id}" ${bookId === book.id ? 'selected' : ''}>${book.title} by ${book.author}</option>`;
    });
    document.getElementById('comment-text').value = '';
    modal.classList.add('active');
}

function submitComment() {
    const bookId = document.getElementById('comment-book').value;
    const text = document.getElementById('comment-text').value.trim();
    if (!bookId || !text) {
        alert('Please select a book and write a comment.');
        return;
    }
    Database.bookComments.add({
        id: Date.now().toString(),
        bookId,
        memberId: currentUser.memberId,
        memberName: currentUser.name,
        comment: text,
        date: new Date().toISOString()
    });
    bookComments = Database.bookComments.getAll();
    document.getElementById('comment-modal').classList.remove('active');
    alert('Comment posted!');
}

function renderCommentsForLibrarian() {
    if (currentUser.role !== 'librarian') return;
    const container = document.getElementById('comments-list');
    if (!container) return;

    if (!bookComments || bookComments.length === 0) {
        container.innerHTML = '<p class="empty-state">No comments yet</p>';
        return;
    }

    const sorted = bookComments.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
    container.innerHTML = sorted.slice(0, 20).map(c => {
        const book = books.find(b => b.id === String(c.bookId));
        const when = c.date ? new Date(c.date).toLocaleString() : '';
        return `
            <div class="comment-item">
                <div>
                    <strong>${book ? book.title : 'Unknown book'}</strong>
                    <p>${c.comment}</p>
                    <p class="comment-meta">By ${c.memberName || 'Member'} • ${when}</p>
                </div>
                <div class="comment-actions">
                    <button class="btn btn-sm btn-danger" onclick="deleteComment('${c.id}')">Delete</button>
                </div>
            </div>
        `;
    }).join('');
}

function deleteComment(commentId) {
    if (currentUser.role !== 'librarian') return;
    if (!confirm('Delete this comment?')) return;
    const remaining = Database.bookComments.getAll().filter(c => c.id !== commentId);
    Database.bookComments.save(remaining);
    bookComments = remaining;
    renderCommentsForLibrarian();
}

function renderTransactions() {
    const tbody = document.getElementById('transactions-table-body');
    if (!tbody) return;
    
    const searchTerm = document.getElementById('transaction-search')?.value.toLowerCase() || '';
    const filter = document.getElementById('transaction-filter')?.value || 'all';
    
    let filteredTransactions = transactions.filter(trans => {
        const book = books.find(b => b.id === String(trans.bookId));
        const member = members.find(m => m.id === String(trans.memberId));
        
        const matchesSearch = !searchTerm ||
            (book && book.title.toLowerCase().includes(searchTerm)) ||
            (member && member.name.toLowerCase().includes(searchTerm));
        
        const matchesFilter = filter === 'all' ||
            (filter === 'borrowed' && trans.status === 'borrowed') ||
            (filter === 'returned' && trans.status === 'returned') ||
            (filter === 'overdue' && isOverdue(trans));
        
        return matchesSearch && matchesFilter;
    });
    
    if (filteredTransactions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No transactions found</td></tr>';
        return;
    }
    
    tbody.innerHTML = filteredTransactions.map(trans => {
        const book = books.find(b => b.id === String(trans.bookId));
        const member = members.find(m => m.id === String(trans.memberId));
        const isOverdueTrans = isOverdue(trans);
        const transactionType = trans.status === 'returned' && trans.returnDate ? 'Return' : 'Borrow';
        
        return `
            <tr>
                <td>${trans.id}</td>
                <td>${book ? book.title : 'N/A'}</td>
                <td>${member ? member.name : 'N/A'}</td>
                <td>${transactionType}</td>
                <td>${trans.date}</td>
                <td>${trans.dueDate || 'N/A'}</td>
                <td>
                    <span class="status-badge ${
                        trans.status === 'returned' ? 'status-returned' :
                        isOverdueTrans ? 'status-overdue' : 'status-borrowed'
                    }">
                        ${trans.status === 'returned' ? 'Returned' :
                          isOverdueTrans ? 'Overdue' : 'Borrowed'}
                    </span>
                </td>
                <td>
                    ${trans.status === 'borrowed' && currentUser.role === 'librarian' ?
                        `<button class="btn btn-sm btn-success" onclick="returnBook('${trans.id}')">Return</button>` :
                        '-'
                    }
                </td>
            </tr>
        `;
    }).join('');
}

function returnBook(transactionId) {
    const transaction = Database.transactions.getAll().find(t => t.id === transactionId);
    if (!transaction) return;
    if (currentUser.role === 'member' && transaction.memberId !== currentUser.memberId) return;
    if (currentUser.role !== 'librarian' && currentUser.role !== 'member') return;
    
    const book = Database.books.findById(transaction.bookId);
    
    Database.transactions.update(transactionId, {
        status: 'returned',
        returnDate: new Date().toISOString().split('T')[0]
    });
    
    if (book) {
        Database.books.update(transaction.bookId, {
            availableCopies: book.availableCopies + 1
        });
    }
    
    transactions = Database.transactions.getAll();
    books = Database.books.getAll();
    showNotification(`Successfully returned "${book ? book.title : 'book'}"!`, 'success');
    renderTransactions();
    renderBooks();
    renderHomeBooks();
    renderPublicBooks();
    renderMyBooks();
    loadDashboard();
}

function isOverdue(transaction) {
    if (transaction.status === 'returned' || !transaction.dueDate) return false;
    return new Date(transaction.dueDate) < new Date();
}

// My Books (Member Dashboard)
function renderMyBooks() {
    if (currentUser.role !== 'member') return;
    
    const tbody = document.getElementById('my-books-table-body');
    const borrowedCountEl = document.getElementById('my-borrowed-count');
const returnedCountEl = document.getElementById('my-returned-count');
    
    if (!tbody) return;
    
    const myTransactions = transactions.filter(t => t.memberId === currentUser.memberId);
    const borrowed = myTransactions.filter(t => t.status === 'borrowed');
const returned = myTransactions.filter(t => t.status === 'returned');
    
    if (borrowedCountEl) borrowedCountEl.textContent = borrowed.length;
if (returnedCountEl) returnedCountEl.textContent = returned.length;

    renderMemberProfileBanner();
    
    if (borrowed.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="empty-state">You haven\'t borrowed any books yet. Use "Borrow Book" to get started.</td></tr>';
        return;
    }
    
    tbody.innerHTML = borrowed.map(trans => {
        const book = books.find(b => b.id === trans.bookId);
        const isOverdueTrans = isOverdue(trans);
        const coverUrl = book ? getBookCoverUrl(book) : '';
        return `
            <tr>
                <td><img src="${coverUrl}" alt="" class="my-books-cover"></td>
                <td><strong>${book ? book.title : 'N/A'}</strong></td>
                <td>${book ? book.author : 'N/A'}</td>
                <td>${trans.date}</td>
                <td>${trans.dueDate || 'N/A'}</td>
                <td>
                    <span class="status-badge ${isOverdueTrans ? 'status-overdue' : 'status-borrowed'}">
                        ${isOverdueTrans ? 'Overdue' : 'Borrowed'}
                    </span>
                </td>
                <td>
                    <button class="btn btn-sm btn-warning" onclick="returnBook('${trans.id}')">Return</button>
                    <button class="btn btn-sm btn-primary" onclick="openCommentModal('${book ? book.id : ''}')">Comment</button>
                </td>
            </tr>
        `;
    }).join('');
}

// Dashboard
function loadDashboard() {
    const totalBooksEl = document.getElementById('total-books');
    const totalMembersEl = document.getElementById('total-members');
    const borrowedBooksEl = document.getElementById('borrowed-books');

    if (totalBooksEl) totalBooksEl.textContent = books.length;
    if (totalMembersEl && currentUser.role === 'librarian') {
        totalMembersEl.textContent = members.length;
    }
    
    const borrowedCount = transactions.filter(t => t.status === 'borrowed').length;
    if (borrowedBooksEl) borrowedBooksEl.textContent = borrowedCount;

    renderAdminProfileBanner();
    // Recent borrowings & transactions (only for librarian)
    if (currentUser.role === 'librarian') {
        const recentBorrowings = transactions
            .filter(t => t.status === 'borrowed')
            .sort((a, b) => new Date(b.date) - new Date(a.date))
            .slice(0, 10);
        
        const recentBorrowingsEl = document.getElementById('recent-borrowings');
        if (recentBorrowingsEl) {
            if (recentBorrowings.length === 0) {
                recentBorrowingsEl.innerHTML = '<p class="empty-state">No borrowings yet</p>';
            } else {
                recentBorrowingsEl.innerHTML = recentBorrowings.map(trans => {
                    const book = books.find(b => b.id === trans.bookId);
                    const member = members.find(m => m.id === trans.memberId);
                    return `
                        <div class="transaction-item">
                            <div>
                                <strong>${book ? book.title : 'N/A'}</strong>
                                <p style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.25rem;">
                                    Borrowed by <strong>${member ? member.name : 'N/A'}</strong> on ${trans.date} • Due: ${trans.dueDate || 'N/A'}
                                </p>
                            </div>
                            <span class="status-badge status-borrowed">Borrowed</span>
                        </div>
                    `;
                }).join('');
            }
        }
        
        const recentTransactions = transactions
            .sort((a, b) => new Date(b.date) - new Date(a.date))
            .slice(0, 5);
        
        const transactionsList = document.getElementById('recent-transactions');
        if (transactionsList) {
            if (recentTransactions.length === 0) {
                transactionsList.innerHTML = '<p class="empty-state">No recent transactions</p>';
            } else {
                transactionsList.innerHTML = recentTransactions.map(trans => {
                    const book = books.find(b => b.id === trans.bookId);
                    const member = members.find(m => m.id === trans.memberId);
                    return `
                        <div class="transaction-item">
                            <div>
                                <strong>${book ? book.title : 'N/A'}</strong>
                                <p style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.25rem;">
                                    ${member ? member.name : 'N/A'} • ${trans.date}
                                </p>
                            </div>
                            <span class="status-badge ${trans.status === 'returned' ? 'status-returned' : 'status-borrowed'}">
                                ${trans.status === 'returned' ? 'Returned' : 'Borrowed'}
                            </span>
                        </div>
                    `;
                }).join('');
            }
        }
        
        // Popular books
        const bookCounts = {};
        transactions.forEach(trans => {
            if (trans.status === 'borrowed') {
                bookCounts[trans.bookId] = (bookCounts[trans.bookId] || 0) + 1;
            }
        });
        
        const popularBooks = Object.entries(bookCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([bookId, count]) => {
                const book = books.find(b => b.id === bookId);
                return { book, count };
            })
            .filter(item => item.book);
        
        const booksList = document.getElementById('popular-books');
        if (booksList) {
            if (popularBooks.length === 0) {
                booksList.innerHTML = '<p class="empty-state">No books available</p>';
            } else {
                booksList.innerHTML = popularBooks.map(({ book, count }) => `
                    <div class="book-item">
                        <div>
                            <strong>${book.title}</strong>
                            <p style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.25rem;">
                                ${book.author}
                            </p>
                        </div>
                        <span style="font-weight: 600;">${count} borrows</span>
                    </div>
                `).join('');
            }
        }

        // Comment management
        renderCommentsForLibrarian();
    }
}

// Search
function setupSearch() {
    const bookSearch = document.getElementById('book-search');
    const homeBookSearch = document.getElementById('home-book-search');
    const memberSearch = document.getElementById('member-search');
    const transactionSearch = document.getElementById('transaction-search');
    const globalSearch = document.getElementById('global-search');
    
    if (bookSearch) {
        bookSearch.addEventListener('input', renderBooks);
    }
    
    if (homeBookSearch) {
        homeBookSearch.addEventListener('input', renderHomeBooks);
    }
    
    if (memberSearch) {
        memberSearch.addEventListener('input', renderMembers);
    }
    
    if (transactionSearch) {
        transactionSearch.addEventListener('input', renderTransactions);
    }
    
    // Category and status filters for home
    const homeCategoryFilter = document.getElementById('home-category-filter');
    const homeStatusFilter = document.getElementById('home-status-filter');
    
    if (homeCategoryFilter) {
        homeCategoryFilter.addEventListener('change', renderHomeBooks);
    }
    
    if (homeStatusFilter) {
        homeStatusFilter.addEventListener('change', renderHomeBooks);
    }
    
    // Filter change handlers
    const bookFilter = document.getElementById('book-filter');
    const transactionFilter = document.getElementById('transaction-filter');
    
    if (bookFilter) {
        bookFilter.addEventListener('change', renderBooks);
    }
    
    if (transactionFilter) {
        transactionFilter.addEventListener('change', renderTransactions);
    }
}

function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
        if (!file) {
            resolve(null);
            return;
        }

        const reader = new FileReader();
        reader.onload = (event) => resolve(event.target.result);
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
    });
}

function getCurrentMember() {
    return currentUser.memberId ? members.find(member => member.id === String(currentUser.memberId)) : null;
}

async function verifyOTP() {
    const entered = document.getElementById('otp-input')?.value.trim();
    if (!entered) {
        showNotification('Please enter the OTP', 'error');
        return;
    }
    if (Date.now() > otpSession.expiry) {
        showNotification('OTP has expired. Please resend.', 'error');
        return;
    }

    try {
        await apiRequest('otp.php', {
            action: 'verify',
            identifier: otpSession.identifier,
            role: otpSession.userData?.role,
            otp_code: entered
        });

        await completeLogin(otpSession.userData);
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function resendOTP() {
    if (!otpSession.userData) return;
    dismissOTPNotification();
    const email = document.getElementById('otp-email-display')?.textContent || '';

    try {
        await sendOTP(email, otpSession.userData);
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function handleRegister() {
    const name = document.getElementById('register-name').value.trim();
    const email = document.getElementById('register-email').value.trim();
    const password = document.getElementById('register-password').value;
    const confirmPassword = document.getElementById('register-confirm-password').value;
    const phone = document.getElementById('register-phone').value.trim();
    const address = document.getElementById('register-address').value.trim();
    const profilePicInput = document.getElementById('register-profile-picture');

    if (password !== confirmPassword) {
        showNotification('Passwords do not match!', 'error');
        return;
    }

    if (password.length < 6) {
        showNotification('Password must be at least 6 characters', 'error');
        return;
    }

    try {
        const profilePicture = profilePicInput.files?.[0]
            ? await fileToDataUrl(profilePicInput.files[0])
            : '';

        await apiRequest('auth.php', {
            action: 'register',
            name,
            email,
            password,
            phone,
            address,
            profile_pic: profilePicture
        });

        await refreshMembers();
        document.getElementById('register-modal').classList.remove('active');
        document.getElementById('register-form').reset();
        document.getElementById('register-profile-preview').innerHTML = '<div class="profile-picture-placeholder"><span>ðŸ‘¤</span></div>';
        document.getElementById('login-modal').classList.add('active');
        showNotification('Registration successful! Please login with your credentials.', 'success');
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function initializeApp() {
    await refreshAppData();
    updateUserDisplay();

    if (!appInitialized) {
        setupMobileMenu();
        setupNavigation();
        setupModals();
        setupForms();
        setupSearch();
        appInitialized = true;
    }

    setupRoleBasedAccess();
    loadDashboard();
    renderBooks();
    renderHomeBooks();
    renderMembers();
    renderTransactions();
    renderMyBooks();
    setupSelfProfile();

    const today = new Date().toISOString().split('T')[0];
    const dueDateInput = document.getElementById('transaction-due-date');
    if (dueDateInput) {
        dueDateInput.value = today;
    }
}

async function logout() {
    sessionStorage.removeItem(SESSION_USER_KEY);
    sessionStorage.removeItem(SESSION_ADMIN_PROFILE_KEY);
    currentUser = { role: null, memberId: null, name: null, adminId: null };
    transactions = [];
    bookComments = [];
    adminProfile = null;

    const publicHome = document.getElementById('public-home');
    const appContainer = document.getElementById('app-container');

    if (publicHome) publicHome.style.display = 'block';
    if (appContainer) appContainer.style.display = 'none';

    await refreshBooks();
    renderPublicBooks();
}

function setupSelfProfile() {
    const profileEl = document.getElementById('user-profile');
    const modal = document.getElementById('self-profile-modal');
    const form = document.getElementById('self-profile-form');
    const preview = document.getElementById('self-profile-preview');
    const fileInput = document.getElementById('self-profile-picture');

    if (!profileEl || !modal || !form || !preview || !fileInput) return;

    if (!profileEl.dataset.boundProfileClick) {
        profileEl.addEventListener('click', () => {
            if (currentUser.role === 'member') openSelfProfileModal();
            else if (currentUser.role === 'librarian') openAdminProfileModal();
        });
        profileEl.dataset.boundProfileClick = 'true';
    }

    if (!fileInput.dataset.boundPreview) {
        fileInput.addEventListener('change', async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            try {
                const image = await fileToDataUrl(file);
                preview.dataset.newImage = image;
                preview.innerHTML = `<img src="${image}" alt="Profile">`;
            } catch (error) {
                showNotification(error.message, 'error');
            }
        });
        fileInput.dataset.boundPreview = 'true';
    }

    if (!form.dataset.boundSubmit) {
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (currentUser.role !== 'member') return;

            const member = getCurrentMember();
            if (!member) {
                showNotification('Member profile not found', 'error');
                return;
            }

            try {
                const payload = await apiRequest('auth.php', {
                    action: 'save_member',
                    id: member.id,
                    name: document.getElementById('self-name').value.trim(),
                    email: document.getElementById('self-email').value.trim(),
                    phone: document.getElementById('self-phone').value.trim(),
                    address: document.getElementById('self-address').value.trim(),
                    profile_pic: preview.dataset.newImage || member.profilePicture || ''
                });

                const normalized = normalizeMember(payload.member);
                members = members.map(item => item.id === normalized.id ? normalized : item);
                currentUser.name = normalized.name;
                sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(currentUser));
                updateUserDisplay();
                renderMemberProfileBanner();
                renderMembers();
                modal.classList.remove('active');
                showNotification('Profile updated!', 'success');
            } catch (error) {
                showNotification(error.message, 'error');
            }
        });
        form.dataset.boundSubmit = 'true';
    }
}

function openSelfProfileModal() {
    if (currentUser.role !== 'member') return;
    const member = getCurrentMember();
    if (!member) return;

    const modal = document.getElementById('self-profile-modal');
    const preview = document.getElementById('self-profile-preview');

    document.getElementById('self-name').value = member.name || '';
    document.getElementById('self-email').value = member.email || '';
    document.getElementById('self-phone').value = member.phone || '';
    document.getElementById('self-address').value = member.address || '';
    preview.dataset.newImage = '';
    preview.innerHTML = member.profilePicture
        ? `<img src="${member.profilePicture}" alt="${member.name}">`
        : `<div class="profile-picture-placeholder"><span>ðŸ‘¤</span></div>`;
    modal.classList.add('active');
}

function openAdminProfileModal() {
    const modal = document.getElementById('admin-profile-modal');
    const preview = document.getElementById('admin-profile-preview');
    const fileInput = document.getElementById('admin-profile-picture');
    const form = document.getElementById('admin-profile-form');
    const admin = adminProfile || { id: currentUser.adminId || '', name: currentUser.name || 'Librarian', profilePicture: null };

    document.getElementById('admin-display-name').value = admin.name || currentUser.name || 'Librarian';
    preview.dataset.newImage = '';
    preview.innerHTML = admin.profilePicture
        ? `<img src="${admin.profilePicture}" alt="Admin">`
        : `<div class="profile-picture-placeholder"><span>ðŸ‘¤</span></div>`;

    fileInput.onchange = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
            const image = await fileToDataUrl(file);
            preview.dataset.newImage = image;
            preview.innerHTML = `<img src="${image}" alt="Admin">`;
        } catch (error) {
            showNotification(error.message, 'error');
        }
    };

    form.onsubmit = async (event) => {
        event.preventDefault();
        try {
            const payload = await apiRequest('auth.php', {
                action: 'update_admin_profile',
                id: admin.id || currentUser.adminId || '',
                name: document.getElementById('admin-display-name').value.trim(),
                profile_pic: preview.dataset.newImage || admin.profilePicture || ''
            });

            adminProfile = payload.admin
                ? {
                    ...payload.admin,
                    id: String(payload.admin.id),
                    profilePicture: payload.admin.profile_pic ?? null
                }
                : null;
            currentUser.name = adminProfile?.name || currentUser.name;
            currentUser.adminId = adminProfile?.id || currentUser.adminId;
            sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(currentUser));
            sessionStorage.setItem(SESSION_ADMIN_PROFILE_KEY, JSON.stringify(adminProfile));
            updateUserDisplay();
            renderAdminProfileBanner();
            modal.classList.remove('active');
            showNotification('Profile updated!', 'success');
        } catch (error) {
            showNotification(error.message, 'error');
        }
    };

    modal.classList.add('active');
}

function renderAdminProfileBanner() {
    if (currentUser.role !== 'librarian') return;
    const admin = adminProfile || { name: currentUser.name || 'Librarian', profilePicture: null };
    const imgEl = document.getElementById('admin-banner-img');
    const nameEl = document.getElementById('admin-banner-name');

    if (nameEl) nameEl.textContent = admin.name;
    if (imgEl) {
        imgEl.innerHTML = admin.profilePicture
            ? `<img src="${admin.profilePicture}" alt="${admin.name}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;">`
            : `<div class="banner-avatar-initials" style="background:${generateAvatarColor(admin.name)};width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:50%;font-size:2rem;font-weight:700;color:white;">${getInitials(admin.name)}</div>`;
    }
}

function renderMemberProfileBanner() {
    if (currentUser.role !== 'member') return;
    const member = getCurrentMember();
    if (!member) return;

    const imgEl = document.getElementById('member-banner-img');
    const nameEl = document.getElementById('member-banner-name');
    const emailEl = document.getElementById('member-banner-email');
    const borrowedEl = document.getElementById('member-banner-borrowed');
    const returnedEl = document.getElementById('member-banner-returned');
    const myTransactions = transactions.filter(transaction => transaction.memberId === currentUser.memberId);

    if (nameEl) nameEl.textContent = member.name;
    if (emailEl) emailEl.textContent = member.email;
    if (borrowedEl) borrowedEl.textContent = myTransactions.filter(transaction => transaction.status === 'borrowed').length;
    if (returnedEl) returnedEl.textContent = myTransactions.filter(transaction => transaction.status === 'returned').length;

    if (imgEl) {
        imgEl.innerHTML = member.profilePicture
            ? `<img src="${member.profilePicture}" alt="${member.name}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;">`
            : `<div class="banner-avatar-initials" style="background:${generateAvatarColor(member.name)};width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:50%;font-size:2rem;font-weight:700;color:white;">${getInitials(member.name)}</div>`;
    }
}

function updateUserDisplay() {
    const userNameEl = document.getElementById('current-user-name');
    const userRoleEl = document.getElementById('current-user-role');
    const userAvatarEl = document.getElementById('user-avatar');
    const name = currentUser.name || 'Guest';

    if (userNameEl) userNameEl.textContent = name;
    if (userRoleEl) userRoleEl.textContent = `(${currentUser.role || 'Guest'})`;

    if (userAvatarEl) {
        const member = currentUser.role === 'member' ? getCurrentMember() : null;
        const photo = member?.profilePicture || adminProfile?.profilePicture || null;

        if (photo) {
            userAvatarEl.innerHTML = `<img src="${photo}" alt="${name}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;">`;
            userAvatarEl.style.background = 'none';
        } else {
            userAvatarEl.innerHTML = '';
            userAvatarEl.textContent = getInitials(name);
            userAvatarEl.style.background = generateAvatarColor(name);
        }
    }
}

async function saveBook() {
    if (currentUser.role !== 'librarian') return;

    const form = document.getElementById('book-form');
    const bookId = form.dataset.bookId;
    const coverInput = document.getElementById('book-cover-upload');
    const saveBtn = document.getElementById('save-book-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
        const existingBook = bookId ? Database.books.findById(bookId) : null;
        const totalCopies = parseInt(document.getElementById('book-copies').value, 10) || 1;
        let coverImage = existingBook?.coverImage || '';

        if (coverInput.files && coverInput.files[0]) {
            coverImage = await handleBookCoverUpload(coverInput.files[0]);
        }

        const payload = {
            action: bookId ? 'update' : 'add',
            isbn: document.getElementById('book-isbn').value.trim(),
            title: document.getElementById('book-title').value.trim(),
            author: document.getElementById('book-author').value.trim(),
            category: document.getElementById('book-category').value,
            year: document.getElementById('book-year').value || '',
            total_copies: totalCopies,
            description: document.getElementById('book-description').value.trim(),
            cover_image: coverImage || ''
        };

        if (bookId && existingBook) {
            const borrowedCopies = existingBook.copies - existingBook.availableCopies;
            payload.id = bookId;
            payload.available_copies = Math.max(0, totalCopies - borrowedCopies);
        }

        await apiRequest('books.php', payload);
        await refreshBooks();
        document.getElementById('book-modal').classList.remove('active');
        showNotification(bookId ? 'Book updated successfully!' : 'Book added successfully!', 'success');
        renderBooks();
        renderHomeBooks();
        renderPublicBooks();
        loadDashboard();
    } catch (error) {
        showNotification(error.message, 'error');
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Book';
    }
}

async function deleteBook(bookId) {
    if (currentUser.role !== 'librarian') return;

    const book = Database.books.findById(bookId);
    if (!book) {
        showNotification('Book not found', 'error');
        return;
    }

    if (transactions.some(transaction => transaction.bookId === String(bookId) && transaction.status === 'borrowed')) {
        showNotification('Cannot delete a book with active borrowings', 'error');
        return;
    }

    if (!confirm(`Are you sure you want to delete "${book.title}"? This action cannot be undone.`)) return;

    try {
        await apiRequest('books.php', { action: 'delete', id: bookId });
        await refreshBooks();
        showNotification('Book deleted successfully!', 'success');
        renderBooks();
        renderHomeBooks();
        renderPublicBooks();
        loadDashboard();
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function saveMember() {
    if (currentUser.role !== 'librarian') return;

    const form = document.getElementById('member-form');
    const memberId = form.dataset.memberId || '';
    const profilePicInput = document.getElementById('member-profile-picture');
    const existingMember = memberId ? Database.members.findById(memberId) : null;

    try {
        const profilePicture = profilePicInput.files?.[0]
            ? await fileToDataUrl(profilePicInput.files[0])
            : existingMember?.profilePicture || '';

        await apiRequest('auth.php', {
            action: 'save_member',
            id: memberId,
            name: document.getElementById('member-name').value.trim(),
            email: document.getElementById('member-email').value.trim(),
            phone: document.getElementById('member-phone').value.trim(),
            address: document.getElementById('member-address').value.trim(),
            profile_pic: profilePicture || '',
            password: memberId ? '' : 'member123'
        });

        await refreshMembers();
        document.getElementById('member-modal').classList.remove('active');
        renderMembers();
        loadDashboard();
        populateMemberSelect();
        showNotification(memberId ? 'Member updated successfully!' : 'Member added. Temporary password: member123', 'success');
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function deleteMember(memberId) {
    if (currentUser.role !== 'librarian') return;
    if (!confirm('Are you sure you want to delete this member?')) return;

    try {
        await apiRequest('auth.php', { action: 'delete_member', id: memberId });
        await Promise.all([refreshMembers(), refreshTransactions()]);
        renderMembers();
        loadDashboard();
        populateMemberSelect();
        showNotification('Member deleted successfully!', 'success');
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function processTransaction() {
    const form = document.getElementById('transaction-form');
    const type = form.dataset.transactionType;
    const bookSelect = document.getElementById('transaction-book');
    const memberSelect = document.getElementById('transaction-member');
    const dueDateInput = document.getElementById('transaction-due-date');
    const forMemberId = form.dataset.memberId || null;
    const isMemberSelf = forMemberId && currentUser.role === 'member';

    if (!isMemberSelf && currentUser.role !== 'librarian') {
        showNotification('Unauthorized action', 'error');
        return;
    }

    try {
        if (type === 'borrow') {
            const bookId = bookSelect.value;
            const memberId = forMemberId || memberSelect?.value || '';
            const dueDate = dueDateInput?.value || '';

            if (!bookId || !memberId || !dueDate) {
                showNotification('Please select a book, member, and due date', 'error');
                return;
            }

            const book = Database.books.findById(bookId);
            await apiRequest('transactions.php', {
                action: 'borrow',
                member_id: memberId,
                book_id: bookId,
                due_date: dueDate
            });

            await Promise.all([refreshBooks(), refreshTransactions()]);
            document.getElementById('transaction-modal').classList.remove('active');
            showNotification(`Successfully borrowed "${book ? book.title : 'book'}"! Due date: ${dueDate}`, 'success');
        } else {
            const transactionId = bookSelect.value;
            if (!transactionId) {
                showNotification('Please select a book to return', 'error');
                return;
            }

            await apiRequest('transactions.php', {
                action: 'return',
                transaction_id: transactionId
            });

            await Promise.all([refreshBooks(), refreshTransactions()]);
            document.getElementById('transaction-modal').classList.remove('active');
            showNotification('Book returned successfully!', 'success');
        }

        renderTransactions();
        renderBooks();
        renderHomeBooks();
        renderPublicBooks();
        renderMyBooks();
        loadDashboard();
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function submitComment() {
    const bookId = document.getElementById('comment-book').value;
    const text = document.getElementById('comment-text').value.trim();

    if (!bookId || !text) {
        showNotification('Please select a book and write a comment.', 'error');
        return;
    }

    try {
        await apiRequest('comments.php', {
            action: 'add',
            member_id: currentUser.memberId,
            book_id: bookId,
            comment: text
        });

        await refreshComments();
        document.getElementById('comment-modal').classList.remove('active');
        showNotification('Comment posted!', 'success');
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function deleteComment(commentId) {
    if (currentUser.role !== 'librarian') return;
    if (!confirm('Delete this comment?')) return;

    try {
        await apiRequest('comments.php', { action: 'delete', id: commentId });
        await refreshComments();
        renderCommentsForLibrarian();
        showNotification('Comment deleted', 'success');
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

async function returnBook(transactionId) {
    if (currentUser.role !== 'librarian' && currentUser.role !== 'member') return;

    try {
        await apiRequest('transactions.php', {
            action: 'return',
            transaction_id: transactionId
        });

        await Promise.all([refreshBooks(), refreshTransactions()]);
        showNotification('Book returned successfully!', 'success');
        renderTransactions();
        renderBooks();
        renderHomeBooks();
        renderPublicBooks();
        renderMyBooks();
        loadDashboard();
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

// Data persistence is now handled by the backend APIs.
function saveData() {}

// Notification system
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.innerHTML = `
        <span class="notification-icon">${type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ'}</span>
        <span class="notification-message">${message}</span>
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => notification.classList.add('show'), 10);
    
    setTimeout(() => {
        notification.classList.remove('show');
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

// Persistent OTP notification (stays until dismissed)
let otpNotificationEl = null;
function showOTPNotification(message) {
    dismissOTPNotification();
    otpNotificationEl = document.createElement('div');
    otpNotificationEl.className = 'notification notification-info';
    otpNotificationEl.innerHTML = `
        <span class="notification-icon">ℹ</span>
        <span class="notification-message">${message}</span>
    `;
    document.body.appendChild(otpNotificationEl);
    setTimeout(() => otpNotificationEl.classList.add('show'), 10);
}

function dismissOTPNotification() {
    if (otpNotificationEl) {
        otpNotificationEl.classList.remove('show');
        setTimeout(() => otpNotificationEl?.remove(), 300);
        otpNotificationEl = null;
    }
}

// Make functions globally available for onclick handlers
window.openBookModal = openBookModal;
window.deleteBook = deleteBook;
window.openMemberModal = openMemberModal;
window.deleteMember = deleteMember;
window.returnBook = returnBook;
window.logout = logout;
window.deleteComment = deleteComment;
window.openLoginModal = openLoginModal;
window.showNotification = showNotification;
window.generateReports = generateReports;
window.openAdminProfileModal = openAdminProfileModal;
window.openSelfProfileModal = openSelfProfileModal;
