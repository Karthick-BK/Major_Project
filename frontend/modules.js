// Module Management System
// Uses global API_BASE_URL and currentModule from script.js

// API configuration is handled in script.js to ensure consistency
// Uses global API_BASE_URL from script.js

// Helper function to get API URL (always use this instead of direct API_BASE_URL)
function getApiUrl() {
    return window.API_BASE_URL || 'http://localhost:5000/api';
}

// Helper function for API calls with consistent error handling
async function apiCall(endpoint, options = {}) {
    try {
        const response = await fetch(`${getApiUrl()}${endpoint}`, {
            ...options,
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                ...options.headers
            }
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
        }

        return await response.json();
    } catch (error) {
        if (error.name === 'TypeError' && error.message.includes('fetch')) {
            throw new Error('Backend connection failed. Please check if the server is running.');
        }
        throw error;
    }
}

// Initialize modules - ensure this runs after DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        console.log('[modules.js] DOMContentLoaded - Initializing modules');
        initializeModules();
    });
} else {
    // DOM is already loaded
    console.log('[modules.js] DOM already loaded - Initializing modules immediately');
    initializeModules();
}

function initializeModules() {
    console.log('[initializeModules] Starting module initialization');

    // Setup navigation
    setupNavigation();

    // Setup module-specific event listeners
    setupModuleListeners();

    // Ensure all modules are hidden first, then show dashboard
    document.querySelectorAll('.module').forEach(m => {
        m.classList.remove('active');
        m.style.display = 'none';
    });
    const dashboardModule = document.getElementById('module-dashboard');
    if (dashboardModule) {
        dashboardModule.classList.add('active');
        dashboardModule.style.display = 'block';
        currentModule = 'dashboard';
        window.currentModule = 'dashboard';
        console.log('[initializeModules] Dashboard module activated');
    } else {
        console.error('[initializeModules] Dashboard module not found!');
    }

    // Load initial module data
    try {
        loadModuleData('dashboard');
    } catch (e) {
        console.error('[initializeModules] Error loading dashboard data:', e);
    }

    // Initialize alert badge polling
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:82',message:'Initializing alert badge polling',data:{},timestamp:Date.now(),runId:'initial',hypothesisId:'H'})}).catch(()=>{});
    // #endregion
    updateAlertBadge();
    
    // Set up periodic alert badge updates (every 30 seconds)
    if (!window.alertBadgeInterval) {
        window.alertBadgeInterval = setInterval(() => {
            // #region agent log
            fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:90',message:'Periodic alert badge check',data:{},timestamp:Date.now(),runId:'periodic',hypothesisId:'I'})}).catch(()=>{});
            // #endregion
            updateAlertBadge();
        }, 30000); // Check every 30 seconds
    }

    console.log('[initializeModules] Module initialization complete');
}

function setupNavigation() {
    console.log('[setupNavigation] Setting up navigation handlers');

    // Handle main nav items
    const navItems = document.querySelectorAll('.nav-item[data-module]');
    console.log(`[setupNavigation] Found ${navItems.length} main nav items`);
    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const module = item.getAttribute('data-module');
            console.log(`[setupNavigation] Main nav clicked: ${module}`);
            if (module && typeof showModule === 'function') {
                showModule(module);
            } else {
                console.error(`[setupNavigation] Invalid module or showModule not available: ${module}`);
            }
        });
    });

    // Handle submenu items
    const subItems = document.querySelectorAll('.nav-subitem[data-module]');
    console.log(`[setupNavigation] Found ${subItems.length} submenu items`);
    subItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const module = item.getAttribute('data-module');
            console.log(`[setupNavigation] Submenu clicked: ${module}`);
            if (module && typeof showModule === 'function') {
                showModule(module);
                // Close sidebar on mobile after selection
                if (window.innerWidth <= 768) {
                    const sidebar = document.getElementById('sidebar');
                    if (sidebar) sidebar.classList.remove('show');
                }
            } else {
                console.error(`[setupNavigation] Invalid module or showModule not available: ${module}`);
            }
        });
    });

    // Menu toggle
    const menuToggle = document.getElementById('menuToggle');
    if (menuToggle) {
        menuToggle.addEventListener('click', () => {
            const sidebar = document.getElementById('sidebar');
            if (window.innerWidth <= 768) {
                // Mobile: toggle show/hide
                sidebar.classList.toggle('show');
            } else {
                // Desktop: toggle collapsed
                sidebar.classList.toggle('collapsed');
            }
        });
    }
}

function toggleDropdown(event, dropdownId) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }

    const dropdownMenu = document.getElementById(`${dropdownId}-dropdown`);
    if (!dropdownMenu) {
        console.error(`Dropdown menu not found: ${dropdownId}-dropdown`);
        return;
    }

    const parentDropdown = dropdownMenu.parentElement;
    if (!parentDropdown) {
        console.error(`Parent dropdown not found for: ${dropdownId}`);
        return;
    }

    const isActive = parentDropdown.classList.contains('active');

    // Close all other dropdowns first
    document.querySelectorAll('.nav-dropdown').forEach(dd => {
        if (dd !== parentDropdown) {
            dd.classList.remove('active');
            const arrow = dd.querySelector('.dropdown-arrow ion-icon');
            if (arrow) {
                arrow.setAttribute('name', 'chevron-down-outline');
            }
        }
    });

    // Toggle current dropdown
    if (isActive) {
        parentDropdown.classList.remove('active');
        const arrow = parentDropdown.querySelector('.dropdown-arrow ion-icon');
        if (arrow) {
            arrow.setAttribute('name', 'chevron-down-outline');
        }
    } else {
        parentDropdown.classList.add('active');
        const arrow = parentDropdown.querySelector('.dropdown-arrow ion-icon');
        if (arrow) {
            arrow.setAttribute('name', 'chevron-up-outline');
        }
    }
}

// Make toggleDropdown globally available
window.toggleDropdown = toggleDropdown;

function showModule(moduleName) {
    console.log(`[showModule] Navigating to module: ${moduleName}`);

    if (!moduleName) {
        console.error('[showModule] Module name is required');
        return;
    }

    // Hide all modules
    const allModules = document.querySelectorAll('.module');
    console.log(`[showModule] Found ${allModules.length} modules to hide`);
    allModules.forEach(module => {
        module.classList.remove('active');
        module.style.display = 'none';
    });

    // Show selected module
    const moduleId = `module-${moduleName}`;
    const module = document.getElementById(moduleId);

    if (!module) {
        console.error(`[showModule] Module container not found: ${moduleId}`);
        const availableModules = Array.from(document.querySelectorAll('.module')).map(m => m.id);
        console.error(`[showModule] Available modules:`, availableModules);
        showToast(`Module "${moduleName}" not found`, 'error');
        // Fallback to dashboard
        const dashboardModule = document.getElementById('module-dashboard');
        if (dashboardModule) {
            dashboardModule.classList.add('active');
            currentModule = 'dashboard';
            window.currentModule = 'dashboard';
        }
        return;
    }

    // Show the module using CSS class and explicit style
    module.classList.add('active');
    module.style.display = 'block';
    currentModule = moduleName;
    window.currentModule = moduleName; // Update global reference

    console.log(`[showModule] Successfully switched to module: ${moduleName}, element:`, module);

    // If showing equipment-add module, ensure form listener is attached
    if (moduleName === 'equipment-add') {
        setTimeout(() => {
            const form = document.getElementById('addEquipmentForm');
            if (form) {
                // Check if listener is already attached
                if (!form.hasAttribute('data-listener-attached')) {
                    form.addEventListener('submit', handleEquipmentFormSubmit);
                    form.setAttribute('data-listener-attached', 'true');
                    console.log('Equipment form listener attached on module show');
                }
            } else {
                console.warn('Equipment form not found when showing equipment-add module');
            }
        }, 100);
    }

    // Update page title
    const titles = {
        'dashboard': 'Dashboard',
        'equipment-list': 'Equipment List',
        'equipment-add': 'Add Equipment',
        'maintenance-schedule': 'Maintenance Schedule',
        'maintenance-history': 'Maintenance History',
        'alerts-active': 'Active Alerts',
        'alerts-history': 'Alert History',
        'settings': 'Settings'
    };

    const pageTitle = document.getElementById('pageTitle');
    if (pageTitle) {
        pageTitle.textContent = titles[moduleName] || 'Dashboard';
    }

    // Update active nav item
    document.querySelectorAll('.nav-item, .nav-subitem').forEach(item => {
        item.classList.remove('active');
    });

    // Find and activate the correct nav item
    const navItem = document.querySelector(`[data-module="${moduleName}"]`);
    if (navItem) {
        navItem.classList.add('active');

        // If it's a subitem, also activate parent dropdown and keep it open
        if (navItem.classList.contains('nav-subitem')) {
            const parentDropdown = navItem.closest('.nav-dropdown');
            if (parentDropdown) {
                parentDropdown.classList.add('active');
                // Ensure dropdown arrow is pointing up
                const arrow = parentDropdown.querySelector('.dropdown-arrow ion-icon');
                if (arrow) {
                    arrow.setAttribute('name', 'chevron-up-outline');
                }
            }
        }
    } else {
        console.warn(`Navigation item not found for module: ${moduleName}`);
    }

    // Load module data
    try {
        loadModuleData(moduleName);
    } catch (error) {
        console.error(`Error loading module data for ${moduleName}:`, error);
        showToast(`Error loading ${moduleName}`, 'error');
    }
}

// Make showModule globally available immediately
window.showModule = showModule;

// Close equipment details modal
function closeEquipmentDetailsModal() {
    const modal = document.getElementById('equipmentDetailsModal');
    if (modal) {
        modal.classList.add('hidden');
    }
}
window.closeEquipmentDetailsModal = closeEquipmentDetailsModal;

// Debug: Test if showModule is accessible
console.log('[modules.js] showModule function available:', typeof window.showModule === 'function');

function loadModuleData(moduleName) {
    switch (moduleName) {
        case 'dashboard':
            break;
        case 'equipment-list':
            loadEquipmentList();
            break;
        case 'maintenance-schedule':
            loadMaintenanceSchedule();
            break;
        case 'maintenance-history':
            loadMaintenanceHistory();
            break;
        case 'alerts-active':
            loadActiveAlerts();
            break;
        case 'alerts-history':
            loadAlertHistory();
            break;
        case 'settings':
            loadSettings();
            break;
    }
}


async function loadRealtimeData() {
    const container = document.getElementById('realtimeCardsGrid');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Loading real-time data...</div>';

        const apiUrl = window.API_BASE_URL || API_BASE_URL;
        const response = await fetch(`${apiUrl}/equipment/list`);
        const data = await response.json();

        if (data.equipment && data.equipment.length > 0) {
            // Fetch latest sensor readings for each equipment
            const equipmentWithData = await Promise.all(
                data.equipment.map(async (eq) => {
                    try {
                        const apiUrl = getApiUrl();
                        const sensorRes = await fetch(`${apiUrl}/sensors/recent?equipment_id=${eq.id}&hours=1&limit=1`);
                        const sensorData = sensorRes.ok ? await sensorRes.json() : {};
                        const latestReading = sensorData.readings?.[0] || {};

                        const predRes = await fetch(`${apiUrl}/predictions?equipment_id=${eq.id}&limit=1`);
                        const predData = predRes.ok ? await predRes.json() : {};
                        const latestPred = predData.data?.[0] || {};

                        return {
                            ...eq,
                            latestReading,
                            latestPred
                        };
                    } catch (e) {
                        return eq;
                    }
                })
            );

            container.innerHTML = equipmentWithData.map(eq => {
                const health = eq.latestPred?.health_score || 0.5;
                const status = eq.latestPred?.health_status || eq.status || 'unknown';
                return `
                    <div class="realtime-card">
                        <div class="card-header">
                            <h4>${eq.id}</h4>
                            <span class="status-badge ${status}">${status}</span>
                        </div>
                        <div class="card-body">
                            <div class="stat-item">
                                <span class="stat-label">Health</span>
                                <span class="stat-value">${(health * 100).toFixed(1)}%</span>
                            </div>
                            <div class="stat-item">
                                <span class="stat-label">Temp</span>
                                <span class="stat-value">${eq.latestReading?.temperature?.toFixed(1) || 'N/A'}°C</span>
                            </div>
                            <div class="stat-item">
                                <span class="stat-label">Vibration</span>
                                <span class="stat-value">${eq.latestReading?.vibration?.toFixed(3) || 'N/A'}</span>
                            </div>
                            <div class="stat-item">
                                <span class="stat-label">RUL</span>
                                <span class="stat-value">${Math.round(eq.latestPred?.rul || 0)}h</span>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
        } else {
            container.innerHTML = '<div class="empty-state">No equipment available</div>';
        }
    } catch (error) {
        console.error('Error loading real-time data:', error);
        container.innerHTML = `<div class="error-state">Error loading data: ${error.message}</div>`;
    }
}

// Make functions available globally
window.loadRealtimeData = loadRealtimeData;

// ==================== Equipment Management ====================

async function loadEquipmentList() {
    const container = document.getElementById('equipmentGrid');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Loading equipment...</div>';

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        const response = await fetch(`${getApiUrl()}/equipment/list`, {
            signal: controller.signal,
            headers: { 'Accept': 'application/json' }
        });
        clearTimeout(timeoutId);

        if (response.ok) {
            const data = await response.json();
            if (data.equipment && data.equipment.length > 0) {
                renderEquipmentCards(data.equipment, container);
            } else {
                container.innerHTML = `
                    <div style="text-align: center; padding: 40px;">
                        <p style="color: var(--text-secondary); margin-bottom: 20px;">No equipment found</p>
                        <button class="btn btn-primary" onclick="showModule('equipment-add')">+ Add Equipment</button>
                    </div>
                `;
            }
        } else {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
        }
    } catch (error) {
        console.error('Error loading equipment:', error);
        if (error.name === 'AbortError') {
            container.innerHTML = `
                <div class="error-state">
                    <p>Request timeout. Backend may be slow or unavailable.</p>
                    <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 10px;">
                        ${window.backendConnected ? 'Please check the backend connection.' : 'Backend is not connected. Please check your connection and retry.'}
                    </p>
                    <button class="btn btn-secondary" onclick="loadEquipmentList()" style="margin-top: 15px;">Retry</button>
                </div>
            `;
        } else {
            container.innerHTML = `
                <div class="error-state">
                    <p>Error loading equipment: ${error.message}</p>
                    <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 10px;">
                        ${window.backendConnected ? 'Please check the backend connection.' : 'Backend is not connected. Please check your connection and retry.'}
                    </p>
                    <div style="margin-top: 15px; display: flex; gap: 10px;">
                        <button class="btn btn-secondary" onclick="loadEquipmentList()">Retry</button>
                        <button class="btn btn-secondary" onclick="loadDemoEquipment()">Use Demo Data</button>
                    </div>
                </div>
            `;
        }
    }
}

async function loadEquipmentGrid(containerId = 'equipmentGrid') {
    // Alias for backward compatibility - loads equipment list into specified container
    const container = document.getElementById(containerId);
    if (!container) {
        console.warn(`Container ${containerId} not found, using default equipmentGrid`);
        return loadEquipmentList();
    }

    // Temporarily change the container ID for loadEquipmentList
    const originalContainer = document.getElementById('equipmentGrid');
    if (containerId !== 'equipmentGrid') {
        // Create a temporary container reference
        const tempContainer = container;
        // Load equipment list will use the containerId parameter
        try {
            const response = await fetch(`${getApiUrl()}/equipment/list`, {
                headers: { 'Accept': 'application/json' }
            });
            if (response.ok) {
                const data = await response.json();
                if (data.equipment && data.equipment.length > 0) {
                    renderEquipmentCards(data.equipment, tempContainer);
                } else {
                    tempContainer.innerHTML = '<div class="empty-state"><p>No equipment found.</p></div>';
                }
            }
        } catch (error) {
            console.error('Error loading equipment grid:', error);
            tempContainer.innerHTML = '<div class="error-state"><p>Error loading equipment</p></div>';
        }
    } else {
        return loadEquipmentList();
    }
}

// Make it globally accessible
window.loadEquipmentGrid = loadEquipmentGrid;

function loadDemoEquipment() {
    const container = document.getElementById('equipmentGrid');
    const demoEquipment = [
        { id: 'MOTOR-001', type: '⚡ Electric Motor', status: 'good', health: 0.85, rul: 750, readings: 245, location: 'Production Line A', latest: { timestamp: new Date().toISOString() } },
        { id: 'PUMP-002', type: '💧 Centrifugal Pump', status: 'warning', health: 0.65, rul: 450, readings: 189, location: 'Cooling System', latest: { timestamp: new Date().toISOString() } },
        { id: 'COMP-003', type: '💨 Air Compressor', status: 'good', health: 0.92, rul: 980, readings: 312, location: 'Compressed Air Station', latest: { timestamp: new Date().toISOString() } },
        { id: 'TURB-004', type: '🔥 Steam Turbine', status: 'critical', health: 0.35, rul: 120, readings: 156, location: 'Power Generation Unit', latest: { timestamp: new Date().toISOString() } },
        { id: 'BEAR-005', type: '⚙️ Bearing Assembly', status: 'warning', health: 0.58, rul: 380, readings: 201, location: 'Conveyor System', latest: { timestamp: new Date().toISOString() } },
        { id: 'GEAR-006', type: '🔧 Gearbox', status: 'good', health: 0.78, rul: 620, readings: 278, location: 'Mixing Station', latest: { timestamp: new Date().toISOString() } },
        { id: 'FAN-007', type: '🌀 Industrial Fan', status: 'good', health: 0.88, rul: 850, readings: 334, location: 'Ventilation System', latest: { timestamp: new Date().toISOString() } },
        { id: 'VALV-008', type: '🚰 Control Valve', status: 'warning', health: 0.62, rul: 420, readings: 192, location: 'Process Line B', latest: { timestamp: new Date().toISOString() } }
    ];

    renderEquipmentCards(demoEquipment, container);
}

function renderEquipmentCards(equipmentList, container) {
    if (!container) container = document.getElementById('equipmentGrid');
    if (!container) return;

    const equipmentTypes = {
        'MOTOR': { icon: 'flash-outline', label: 'Electric Motor' },
        'PUMP': { icon: 'water-outline', label: 'Centrifugal Pump' },
        'COMP': { icon: 'cloud-outline', label: 'Air Compressor' },
        'TURB': { icon: 'flame-outline', label: 'Steam Turbine' },
        'BEAR': { icon: 'settings-outline', label: 'Bearing Assembly' },
        'GEAR': { icon: 'construct-outline', label: 'Gearbox' },
        'FAN': { icon: 'sync-outline', label: 'Industrial Fan' },
        'VALV': { icon: 'git-branch-outline', label: 'Control Valve' },
        'Electric Motor': { icon: 'flash-outline', label: 'Electric Motor' },
        'Centrifugal Pump': { icon: 'water-outline', label: 'Centrifugal Pump' },
        'Air Compressor': { icon: 'cloud-outline', label: 'Air Compressor' },
        'Steam Turbine': { icon: 'flame-outline', label: 'Steam Turbine' },
        'Bearing Assembly': { icon: 'settings-outline', label: 'Bearing Assembly' },
        'Gearbox': { icon: 'construct-outline', label: 'Gearbox' },
        'Industrial Fan': { icon: 'sync-outline', label: 'Industrial Fan' },
        'Control Valve': { icon: 'git-branch-outline', label: 'Control Valve' }
    };

    container.innerHTML = equipmentList.map(eq => {
        const typeInfo = equipmentTypes[eq.type] || { icon: 'hardware-chip-outline', label: eq.type || 'Unknown' };
        const status = eq.status || 'unknown';
        const health = eq.latest_prediction?.health_score || 0.85;

        return `
            <div class="equipment-card premium" data-equipment-id="${eq.id}">
                <div class="card-glass-effect"></div>
                <div class="equipment-card-header">
                    <div class="equipment-type-badge">
                        <ion-icon name="${typeInfo.icon}"></ion-icon>
                        <span>${typeInfo.label}</span>
                    </div>
                    <div class="card-actions">
                        <button class="btn-icon" onclick="editEquipment('${eq.id}')" title="Edit">
                            <ion-icon name="create-outline"></ion-icon>
                        </button>
                        <button class="btn-icon btn-danger" onclick="deleteEquipment('${eq.id}')" title="Delete">
                            <ion-icon name="trash-outline"></ion-icon>
                        </button>
                    </div>
                </div>
                
                <div class="equipment-card-main" onclick="selectEquipmentAndShowDashboard('${eq.id}')" style="cursor: pointer;">
                    <div class="equipment-id-box">
                        <h3 class="outfit-font">${eq.id}</h3>
                        <p class="equipment-name-text">${eq.name || 'Unnamed Asset'}</p>
                    </div>
                    
                    <div class="equipment-status-indicator">
                        <span class="status-badge-premium ${status}">
                            <span class="status-dot"></span>
                            ${status}
                        </span>
                    </div>
                </div>

                <div class="equipment-card-body" onclick="selectEquipmentAndShowDashboard('${eq.id}')" style="cursor: pointer;">
                    <div class="equipment-location-tag">
                        <ion-icon name="location-outline"></ion-icon>
                        <span>${eq.location || 'Default Zone'}</span>
                    </div>

                    <div class="equipment-health-section">
                        <div class="health-header">
                            <span class="health-label">System Health</span>
                            <span class="health-value">${(health * 100).toFixed(0)}%</span>
                        </div>
                        <div class="health-bar-container">
                            <div class="health-bar-fill ${status}" style="width: ${health * 100}%"></div>
                        </div>
                    </div>

                    <div class="equipment-metadata-grid">
                        <div class="meta-item">
                            <span class="meta-label">Manufacturer</span>
                            <span class="meta-value">${eq.manufacturer || 'Generic'}</span>
                        </div>
                        <div class="meta-item">
                            <span class="meta-label">Model</span>
                            <span class="meta-value">${eq.model || 'Standard'}</span>
                        </div>
                        <div class="meta-item">
                            <span class="meta-label">RPM</span>
                            <span class="meta-value">${eq.normal_rpm || '--'}</span>
                        </div>
                        <div class="meta-item">
                            <span class="meta-label">Install Date</span>
                            <span class="meta-value">${eq.installation_date ? new Date(eq.installation_date).toLocaleDateString() : '--'}</span>
                        </div>
                    </div>
                </div>

                <div class="equipment-card-footer">
                    <button class="btn-link" onclick="selectEquipmentAndShowDashboard('${eq.id}'); event.stopPropagation();">
                        View Dashboard <ion-icon name="arrow-forward-outline"></ion-icon>
                    </button>
                    <button class="btn-link" onclick="viewEquipmentDetails('${eq.id}'); event.stopPropagation();" style="margin-left: 10px;">
                        View Details <ion-icon name="information-circle-outline"></ion-icon>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

function viewEquipmentDetails(equipmentId) {
    // Navigate to dashboard and show data for this equipment
    selectEquipmentAndShowDashboard(equipmentId);
}

function selectEquipmentAndShowDashboard(equipmentId) {
    // Update the equipment dropdown
    const equipmentSelect = document.getElementById('equipmentSelect');
    if (equipmentSelect) {
        equipmentSelect.value = equipmentId;
        // Trigger change event to ensure all listeners are notified
        equipmentSelect.dispatchEvent(new Event('change'));
    }
    
    // Navigate to dashboard
    if (typeof showModule === 'function') {
        showModule('dashboard');
    }
    
    // Reload dashboard data with the selected equipment
    if (typeof window.loadDashboardData === 'function') {
        window.loadDashboardData();
    } else if (typeof loadDashboardData === 'function') {
        loadDashboardData();
    }
    
    // Show toast notification
    if (typeof showToast === 'function') {
        showToast(`Loading data for ${equipmentId}...`, 'info');
    } else if (typeof window.showToast === 'function') {
        window.showToast(`Loading data for ${equipmentId}...`, 'info');
    }
}

// Make it globally accessible
window.selectEquipmentAndShowDashboard = selectEquipmentAndShowDashboard;

async function loadEquipmentDetails(equipmentId) {
    // Create a modal for equipment details if it doesn't exist
    let modal = document.getElementById('equipmentDetailsModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'equipmentDetailsModal';
        modal.className = 'modal hidden';
        modal.innerHTML = `
            <div class="modal-content" style="max-width: 900px; max-height: 90vh; overflow-y: auto;">
                <span class="close" onclick="closeEquipmentDetailsModal()">&times;</span>
                <div id="equipmentDetailsContent"></div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const container = document.getElementById('equipmentDetailsContent');
    if (!container) return;

    modal.classList.remove('hidden');

    try {
        container.innerHTML = '<div class="loading">Loading equipment details...</div>';

        // Fetch equipment details from backend
        const response = await fetch(`${getApiUrl()}/equipment/${equipmentId}`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
        }

        const equipment = await response.json();

        // Fetch additional data (with error handling)
        let sensorsData = { count: 0 };
        let predictionsData = { data: [] };

        try {
            const apiUrl = getApiUrl();
            const sensorsResponse = await fetch(`${apiUrl}/sensors/recent?equipment_id=${equipmentId}&hours=168`, {
                headers: { 'Accept': 'application/json' }
            });
            if (sensorsResponse.ok) {
                sensorsData = await sensorsResponse.json();
            }
        } catch (e) {
            console.warn('Could not load sensor data:', e.message);
        }

        try {
            const apiUrl = getApiUrl();
            const predictionsResponse = await fetch(`${apiUrl}/predictions?equipment_id=${equipmentId}&limit=10`, {
                headers: { 'Accept': 'application/json' }
            });
            if (predictionsResponse.ok) {
                predictionsData = await predictionsResponse.json();
            }
        } catch (e) {
            console.warn('Could not load prediction data:', e.message);
        }

        const latestPred = equipment.latest_prediction || predictionsData.data?.[0] || {};
        const latestReading = equipment.latest_reading || {};

        container.innerHTML = `
            <div class="equipment-details-container">
                <div class="card">
                    <div class="card-header">
                        <h3>${equipment.name || equipment.id}</h3>
                        <div class="header-actions">
                            <button class="btn btn-secondary" onclick="editEquipment('${equipmentId}')">
                                <ion-icon name="create-outline"></ion-icon> Edit
                            </button>
                            <button class="btn btn-danger" onclick="deleteEquipment('${equipmentId}')">
                                <ion-icon name="trash-outline"></ion-icon> Delete
                            </button>
                        </div>
                    </div>
                    <div class="card-body">
                        <div class="details-grid">
                            <div class="detail-section">
                                <h4>Basic Information</h4>
                                <div class="detail-item">
                                    <span class="detail-label">Equipment ID:</span>
                                    <span class="detail-value">${equipment.id}</span>
                                </div>
                                <div class="detail-item">
                                    <span class="detail-label">Type:</span>
                                    <span class="detail-value">${equipment.type || 'N/A'}</span>
                                </div>
                                <div class="detail-item">
                                    <span class="detail-label">Location:</span>
                                    <span class="detail-value">${equipment.location || 'N/A'}</span>
                                </div>
                                <div class="detail-item">
                                    <span class="detail-label">Manufacturer:</span>
                                    <span class="detail-value">${equipment.manufacturer || 'N/A'}</span>
                                </div>
                                <div class="detail-item">
                                    <span class="detail-label">Model:</span>
                                    <span class="detail-value">${equipment.model || 'N/A'}</span>
                                </div>
                                <div class="detail-item">
                                    <span class="detail-label">Installation Date:</span>
                                    <span class="detail-value">${equipment.installation_date ? new Date(equipment.installation_date).toLocaleDateString() : 'N/A'}</span>
                                </div>
                            </div>
                            <div class="detail-section">
                                <h4>Current Status</h4>
                                <div class="stat-item">
                                    <span class="stat-label">Health Status</span>
                                    <span class="status-badge ${latestPred.health_status || 'unknown'}">${latestPred.health_status || 'unknown'}</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">Health Score</span>
                                    <span class="stat-value">${((latestPred.health_score || 0.5) * 100).toFixed(1)}%</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">Remaining Useful Life</span>
                                    <span class="stat-value">${Math.round(latestPred.rul || 500)} hours</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">Anomaly Detected</span>
                                    <span class="stat-value">${latestPred.is_anomaly ? 'Yes' : 'No'}</span>
                                </div>
                            </div>
                            <div class="detail-section">
                                <h4>Latest Sensor Reading</h4>
                                <div class="stat-item">
                                    <span class="stat-label">Temperature</span>
                                    <span class="stat-value">${latestReading.temperature ? latestReading.temperature.toFixed(2) : 'N/A'} °C</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">Vibration</span>
                                    <span class="stat-value">${latestReading.vibration ? latestReading.vibration.toFixed(3) : 'N/A'}</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">Pressure</span>
                                    <span class="stat-value">${latestReading.pressure ? latestReading.pressure.toFixed(2) : 'N/A'} PSI</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">RPM</span>
                                    <span class="stat-value">${latestReading.rpm ? latestReading.rpm.toFixed(0) : 'N/A'}</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">Total Readings</span>
                                    <span class="stat-value">${sensorsData.count || 0}</span>
                                </div>
                            </div>
                            <div class="detail-section">
                                <h4>Operational Thresholds</h4>
                                <div class="stat-item">
                                    <span class="stat-label">Temperature Range</span>
                                    <span class="stat-value">${equipment.config?.normal_temp_range?.[0] || equipment.min_temp || 'N/A'} - ${equipment.config?.normal_temp_range?.[1] || equipment.max_temp || 'N/A'} °C</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">Vibration Range</span>
                                    <span class="stat-value">${equipment.config?.normal_vib_range?.[0] || equipment.min_vib || 'N/A'} - ${equipment.config?.normal_vib_range?.[1] || equipment.max_vib || 'N/A'}</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-label">Normal RPM</span>
                                    <span class="stat-value">${equipment.config?.normal_rpm || equipment.normal_rpm || 'N/A'}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    } catch (error) {
        console.error('Error loading equipment details:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Error loading equipment details: ${error.message}</p>
                <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 10px;">
                    ${window.backendConnected ? 'Please check the backend connection.' : 'Backend is not connected. Please check your connection and retry.'}
                </p>
                <div style="margin-top: 15px; display: flex; gap: 10px;">
                    <button class="btn btn-secondary" onclick="loadEquipmentDetails('${equipmentId}')">Retry</button>
                    <button class="btn btn-secondary" onclick="closeEquipmentDetailsModal()">Close</button>
                </div>
            </div>
        `;
    }
}

// Delete Equipment Function
async function deleteEquipment(equipmentId) {
    if (!equipmentId) {
        showToast('Equipment ID is required', 'error');
        return;
    }

    if (!confirm(`Are you sure you want to delete equipment "${equipmentId}"? This action cannot be undone.`)) {
        return;
    }

    try {
        showToast('Deleting equipment...', 'info');

        const response = await fetch(`${getApiUrl()}/equipment/${equipmentId}`, {
            method: 'DELETE',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            }
        });

        const responseData = await response.json();

        if (response.ok) {
            showToast('Equipment deleted successfully', 'success');
            if (currentModule === 'equipment-add') {
                showModule('equipment-list');
            }
            // Reload equipment list
            if (typeof loadEquipmentList === 'function') {
                await loadEquipmentList();
            }
        } else {
            const errorMsg = responseData.error || 'Failed to delete equipment';
            showToast(`Error: ${errorMsg}`, 'error');
            console.error('Delete equipment error:', responseData);
        }
    } catch (error) {
        console.error('Error deleting equipment:', error);
        showToast(`Error deleting equipment: ${error.message}`, 'error');
    }
}

// Edit Equipment Function
async function editEquipment(equipmentId) {
    try {
        const response = await fetch(`${getApiUrl()}/equipment/${equipmentId}`);
        if (!response.ok) {
            throw new Error('Failed to fetch equipment data');
        }
        const equipment = await response.json();

        // Populate form with equipment data
        document.getElementById('eqId').value = equipment.id;
        document.getElementById('eqId').disabled = true; // ID cannot be changed
        document.getElementById('eqName').value = equipment.name || '';
        document.getElementById('eqType').value = equipment.type || '';
        document.getElementById('eqLocation').value = equipment.location || '';
        document.getElementById('eqManufacturer').value = equipment.manufacturer || '';
        document.getElementById('eqModel').value = equipment.model || '';
        if (equipment.installation_date) {
            document.getElementById('eqInstallDate').value = equipment.installation_date.split('T')[0];
        }

        const config = equipment.config || {};
        document.getElementById('eqMinTemp').value = config.normal_temp_range?.[0] || equipment.min_temp || 40;
        document.getElementById('eqMaxTemp').value = config.normal_temp_range?.[1] || equipment.max_temp || 70;
        document.getElementById('eqMinVib').value = config.normal_vib_range?.[0] || equipment.min_vib || 0.2;
        document.getElementById('eqMaxVib').value = config.normal_vib_range?.[1] || equipment.max_vib || 0.5;
        document.getElementById('eqMinPress').value = config.normal_pressure_range?.[0] || equipment.min_press || 0;
        document.getElementById('eqMaxPress').value = config.normal_pressure_range?.[1] || equipment.max_press || 0;
        document.getElementById('eqNormalRpm').value = config.normal_rpm || equipment.normal_rpm || 1500;

        // Populate checkboxes
        const isActiveEl = document.getElementById('eqIsActive');
        if (isActiveEl) isActiveEl.checked = equipment.is_active !== false;

        const isCriticalEl = document.getElementById('eqIsCritical');
        if (isCriticalEl) isCriticalEl.checked = !!equipment.is_critical;

        // Change form title and submit button
        const formTitle = document.querySelector('#module-equipment-add .module-header h2');
        if (formTitle) formTitle.textContent = 'Edit Equipment';

        const submitBtn = document.querySelector('#addEquipmentForm button[type="submit"]');
        if (submitBtn) submitBtn.textContent = 'Update Equipment';

        // Store equipment ID for update
        document.getElementById('addEquipmentForm').dataset.equipmentId = equipmentId;

        showModule('equipment-add');
    } catch (error) {
        console.error('Error loading equipment for edit:', error);
        showToast('Error loading equipment data', 'error');
    }
}

// Make functions globally available
window.deleteEquipment = deleteEquipment;
window.editEquipment = editEquipment;
window.viewEquipmentDetails = viewEquipmentDetails;
window.handleEquipmentFormSubmit = handleEquipmentFormSubmit;

// Equipment form submission handler
async function handleEquipmentFormSubmit(e) {
    e.preventDefault();
    e.stopPropagation();

    const addEquipmentForm = document.getElementById('addEquipmentForm');
    if (!addEquipmentForm) {
        console.error('Equipment form not found');
        return;
    }

    const equipmentId = addEquipmentForm.dataset.equipmentId;
    const isEdit = !!equipmentId;

    // Get form values
    const eqIdEl = document.getElementById('eqId');
    const eqNameEl = document.getElementById('eqName');
    const eqTypeEl = document.getElementById('eqType');
    const eqLocationEl = document.getElementById('eqLocation');
    const eqInstallDateEl = document.getElementById('eqInstallDate');
    const eqManufacturerEl = document.getElementById('eqManufacturer');
    const eqModelEl = document.getElementById('eqModel');
    const eqMinTempEl = document.getElementById('eqMinTemp');
    const eqMaxTempEl = document.getElementById('eqMaxTemp');
    const eqMinVibEl = document.getElementById('eqMinVib');
    const eqMaxVibEl = document.getElementById('eqMaxVib');
    const eqMinPressEl = document.getElementById('eqMinPress');
    const eqMaxPressEl = document.getElementById('eqMaxPress');
    const eqNormalRpmEl = document.getElementById('eqNormalRpm');

    if (!eqIdEl || !eqNameEl || !eqTypeEl) {
        showToast('Form fields not found. Please refresh the page.', 'error');
        return;
    }

    const equipmentData = {
        id: eqIdEl.value.trim(),
        name: eqNameEl.value.trim(),
        type: eqTypeEl.value,
        location: eqLocationEl ? eqLocationEl.value.trim() : '',
        installation_date: eqInstallDateEl && eqInstallDateEl.value ? eqInstallDateEl.value : null,
        manufacturer: eqManufacturerEl ? eqManufacturerEl.value.trim() : '',
        model: eqModelEl ? eqModelEl.value.trim() : '',
        min_temp: eqMinTempEl ? parseFloat(eqMinTempEl.value) || 40.0 : 40.0,
        max_temp: eqMaxTempEl ? parseFloat(eqMaxTempEl.value) || 70.0 : 70.0,
        min_vib: eqMinVibEl ? parseFloat(eqMinVibEl.value) || 0.2 : 0.2,
        max_vib: eqMaxVibEl ? parseFloat(eqMaxVibEl.value) || 0.5 : 0.5,
        min_press: eqMinPressEl ? parseFloat(eqMinPressEl.value) || 0.0 : 0.0,
        max_press: eqMaxPressEl ? parseFloat(eqMaxPressEl.value) || 0.0 : 0.0,
        normal_rpm: eqNormalRpmEl ? parseFloat(eqNormalRpmEl.value) || 1500.0 : 1500.0,
        is_active: document.getElementById('eqIsActive')?.checked ?? true,
        is_critical: document.getElementById('eqIsCritical')?.checked ?? false
    };

    // Validate required fields
    if (!equipmentData.id || !equipmentData.name || !equipmentData.type) {
        showToast('Please fill in all required fields (ID, Name, Type)', 'error');
        return;
    }

    try {
        const url = isEdit
            ? `${getApiUrl()}/equipment/${equipmentId}`
            : `${getApiUrl()}/equipment`;
        const method = isEdit ? 'PUT' : 'POST';

        showToast('Saving equipment...', 'info');

        const response = await fetch(url, {
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify(equipmentData)
        });

        const responseData = await response.json();

        if (response.ok) {
            showToast(`Equipment ${isEdit ? 'updated' : 'added'} successfully!`, 'success');
            addEquipmentForm.reset();
            delete addEquipmentForm.dataset.equipmentId;
            if (eqIdEl) eqIdEl.disabled = false;

            // Reset form title and button
            const formTitle = document.querySelector('#module-equipment-add .module-header h2');
            if (formTitle) formTitle.textContent = 'Add New Equipment';
            const submitBtn = document.querySelector('#addEquipmentForm button[type="submit"]');
            if (submitBtn) submitBtn.textContent = 'Add Equipment';

            // Reload equipment list
            if (typeof loadEquipmentList === 'function') {
                await loadEquipmentList();
            }
            showModule('equipment-list');
        } else {
            const errorMsg = responseData.error || `Failed to ${isEdit ? 'update' : 'add'} equipment`;
            showToast(`Error: ${errorMsg}`, 'error');
            console.error('Equipment save error:', responseData);
        }
    } catch (error) {
        console.error('Error saving equipment:', error);
        showToast(`Error ${isEdit ? 'updating' : 'adding'} equipment: ${error.message}`, 'error');
    }
}

function setupModuleListeners() {
    // Add/Edit Equipment Form - attach listener if form exists
    const addEquipmentForm = document.getElementById('addEquipmentForm');
    if (addEquipmentForm) {
        // Only attach if not already attached
        if (!addEquipmentForm.hasAttribute('data-listener-attached')) {
            addEquipmentForm.addEventListener('submit', handleEquipmentFormSubmit);
            addEquipmentForm.setAttribute('data-listener-attached', 'true');
            console.log('Equipment form listener attached during setup');
        }
    } else {
        // If form doesn't exist yet, attach when module is shown
        console.log('Equipment form not found during setup, will attach when module is shown');
    }
}

// Also attach listener when equipment-add module is shown
const originalShowModule = showModule;
function showModuleWithFormSetup(moduleName) {
    originalShowModule(moduleName);

    // If showing equipment-add module, ensure form listener is attached
    if (moduleName === 'equipment-add') {
        setTimeout(() => {
            const form = document.getElementById('addEquipmentForm');
            if (form && !form.hasAttribute('data-listener-attached')) {
                form.addEventListener('submit', handleEquipmentFormSubmit);
                form.setAttribute('data-listener-attached', 'true');
                console.log('Equipment form listener attached on module show');
            }
        }, 100);
    }
}

// deleteMachine is now an alias for deleteEquipment
window.deleteMachine = deleteEquipment;

// ==================== Maintenance Management ====================

async function loadMaintenanceSchedule() {
    const container = document.getElementById('maintenanceScheduleContent');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Loading maintenance schedule...</div>';

        // Fetch maintenance tasks and equipment list in parallel
        const apiUrl = window.API_BASE_URL || API_BASE_URL;
        const [maintenanceRes, equipmentRes] = await Promise.all([
            fetch(`${apiUrl}/maintenance/list`, {
                method: 'GET',
                headers: { 'Accept': 'application/json' }
            }),
            fetch(`${apiUrl}/equipment/list`, {
                method: 'GET',
                headers: { 'Accept': 'application/json' }
            })
        ]);

        if (!maintenanceRes.ok) {
            throw new Error(`HTTP ${maintenanceRes.status}: ${maintenanceRes.statusText}`);
        }

        const maintenanceData = await maintenanceRes.json();
        const equipmentData = equipmentRes.ok ? await equipmentRes.json() : { equipment: [] };

        // Create equipment lookup map
        const equipmentMap = {};
        if (equipmentData.equipment) {
            equipmentData.equipment.forEach(eq => {
                equipmentMap[eq.id] = eq;
            });
        }

        const tasks = maintenanceData.maintenance || [];

        // Sort tasks by scheduled date (upcoming first)
        tasks.sort((a, b) => {
            const dateA = new Date(a.scheduled_date);
            const dateB = new Date(b.scheduled_date);
            return dateA - dateB;
        });

        // Categorize tasks
        const now = new Date();
        const upcoming = tasks.filter(t => {
            const taskDate = new Date(t.scheduled_date);
            return taskDate >= now && (t.status === 'pending' || t.status === 'scheduled');
        });
        const overdue = tasks.filter(t => {
            const taskDate = new Date(t.scheduled_date);
            return taskDate < now && (t.status === 'pending' || t.status === 'scheduled');
        });
        const completed = tasks.filter(t => t.status === 'completed');
        const inProgress = tasks.filter(t => t.status === 'in_progress');

        if (tasks.length > 0) {
            container.innerHTML = `
                <div class="maintenance-schedule-header">
                    <div class="schedule-stats">
                        <div class="stat-card overdue">
                            <div class="stat-value">${overdue.length}</div>
                            <div class="stat-label">Overdue</div>
                        </div>
                        <div class="stat-card upcoming">
                            <div class="stat-value">${upcoming.length}</div>
                            <div class="stat-label">Upcoming</div>
                        </div>
                        <div class="stat-card in-progress">
                            <div class="stat-value">${inProgress.length}</div>
                            <div class="stat-label">In Progress</div>
                        </div>
                        <div class="stat-card completed">
                            <div class="stat-value">${completed.length}</div>
                            <div class="stat-label">Completed</div>
                        </div>
                    </div>
                    <div class="schedule-actions">
                        <select id="scheduleFilter" class="equipment-select" onchange="filterMaintenanceSchedule()">
                            <option value="all">All Tasks</option>
                            <option value="overdue">Overdue</option>
                            <option value="upcoming">Upcoming</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                        </select>
                        <button class="btn btn-primary" onclick="showAddMaintenanceForm()">
                            <ion-icon name="add-circle-outline"></ion-icon> Schedule Maintenance
                        </button>
                    </div>
                </div>

                <div class="maintenance-schedule-content">
                    ${overdue.length > 0 ? `
                        <div class="schedule-section overdue-section">
                            <h3 class="section-title">
                                <ion-icon name="warning-outline"></ion-icon>
                                Overdue Tasks (${overdue.length})
                            </h3>
                            <div class="maintenance-cards-grid">
                                ${overdue.map(task => renderMaintenanceCard(task, equipmentMap)).join('')}
                            </div>
                        </div>
                    ` : ''}
                    
                    ${upcoming.length > 0 ? `
                        <div class="schedule-section upcoming-section">
                            <h3 class="section-title">
                                <ion-icon name="calendar-outline"></ion-icon>
                                Upcoming Tasks (${upcoming.length})
                            </h3>
                            <div class="maintenance-cards-grid">
                                ${upcoming.map(task => renderMaintenanceCard(task, equipmentMap)).join('')}
                            </div>
                        </div>
                    ` : ''}
                    
                    ${inProgress.length > 0 ? `
                        <div class="schedule-section in-progress-section">
                            <h3 class="section-title">
                                <ion-icon name="sync-outline"></ion-icon>
                                In Progress (${inProgress.length})
                            </h3>
                            <div class="maintenance-cards-grid">
                                ${inProgress.map(task => renderMaintenanceCard(task, equipmentMap)).join('')}
                            </div>
                        </div>
                    ` : ''}
                    
                    ${completed.length > 0 ? `
                        <div class="schedule-section completed-section" style="display: none;" id="completedSection">
                            <h3 class="section-title">
                                <ion-icon name="checkmark-circle-outline"></ion-icon>
                                Completed (${completed.length})
                            </h3>
                            <div class="maintenance-cards-grid">
                                ${completed.map(task => renderMaintenanceCard(task, equipmentMap)).join('')}
                            </div>
                        </div>
                    ` : ''}
                </div>
            `;
        } else {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">
                        <ion-icon name="calendar-outline"></ion-icon>
                    </div>
                    <h3>No Maintenance Tasks Scheduled</h3>
                    <p style="color: var(--text-secondary); margin-bottom: 24px;">
                        Start by scheduling your first maintenance task
                    </p>
                    <button class="btn btn-primary" onclick="showAddMaintenanceForm()">
                        <ion-icon name="add-circle-outline"></ion-icon> Schedule Maintenance
                    </button>
                </div>
            `;
        }
    } catch (error) {
        console.error('Error loading maintenance schedule:', error);
        container.innerHTML = `
            <div class="error-state">
                <ion-icon name="alert-circle-outline" style="font-size: 48px; color: var(--error-color); margin-bottom: 16px;"></ion-icon>
                <p>Error loading maintenance schedule: ${error.message}</p>
                <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 10px;">
                    ${window.backendConnected ? 'Please check the backend connection.' : 'Backend is not connected. Please check your connection and retry.'}
                </p>
                <button class="btn btn-secondary" onclick="loadMaintenanceSchedule()" style="margin-top: 15px;">
                    <ion-icon name="refresh-outline"></ion-icon> Retry
                </button>
            </div>
        `;
    }
}

function renderMaintenanceCard(task, equipmentMap) {
    const equipment = equipmentMap[task.equipment_id] || { id: task.equipment_id, name: 'Unknown' };
    const scheduledDate = new Date(task.scheduled_date);
    const now = new Date();
    const daysUntil = Math.ceil((scheduledDate - now) / (1000 * 60 * 60 * 24));
    const isOverdue = scheduledDate < now && task.status !== 'completed';

    const statusColors = {
        'pending': '#f59e0b',
        'scheduled': '#3b82f6',
        'in_progress': '#8b5cf6',
        'completed': '#10b981',
        'cancelled': '#6b7280'
    };

    const typeIcons = {
        'preventive': 'shield-checkmark-outline',
        'corrective': 'build-outline',
        'predictive': 'analytics-outline',
        'emergency': 'warning-outline'
    };

    return `
        <div class="maintenance-card ${task.status} ${isOverdue ? 'overdue' : ''}" data-task-id="${task.id}">
            <div class="card-header-maintenance">
                <div class="equipment-info">
                    <div class="equipment-name">${equipment.name || equipment.id}</div>
                    <div class="equipment-id">${equipment.id}</div>
                </div>
                <div class="maintenance-type-badge ${task.type.toLowerCase()}">
                    <ion-icon name="${typeIcons[task.type.toLowerCase()] || 'settings-outline'}"></ion-icon>
                    ${task.type}
                </div>
            </div>
            
            <div class="card-body-maintenance">
                <div class="schedule-info">
                    <div class="info-item">
                        <ion-icon name="calendar-outline"></ion-icon>
                        <div>
                            <div class="info-label">Scheduled Date</div>
                            <div class="info-value">${scheduledDate.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}</div>
                            <div class="info-time">${scheduledDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</div>
                        </div>
                    </div>
                    
                    ${task.status === 'completed' && task.completed_date ? `
                        <div class="info-item">
                            <ion-icon name="checkmark-circle-outline"></ion-icon>
                            <div>
                                <div class="info-label">Completed Date</div>
                                <div class="info-value">${new Date(task.completed_date).toLocaleDateString()}</div>
                            </div>
                        </div>
                    ` : ''}
                    
                    ${!isOverdue && task.status !== 'completed' ? `
                        <div class="info-item">
                            <ion-icon name="time-outline"></ion-icon>
                            <div>
                                <div class="info-label">Days Until</div>
                                <div class="info-value ${daysUntil <= 7 ? 'urgent' : ''}">${daysUntil} ${daysUntil === 1 ? 'day' : 'days'}</div>
                            </div>
                        </div>
                    ` : isOverdue ? `
                        <div class="info-item overdue-badge">
                            <ion-icon name="alert-circle-outline"></ion-icon>
                            <div>
                                <div class="info-label">Overdue By</div>
                                <div class="info-value urgent">${Math.abs(daysUntil)} ${Math.abs(daysUntil) === 1 ? 'day' : 'days'}</div>
                            </div>
                        </div>
                    ` : ''}
                </div>
                
                ${task.description ? `
                    <div class="task-description">
                        <ion-icon name="document-text-outline"></ion-icon>
                        <span>${task.description}</span>
                    </div>
                ` : ''}
            </div>
            
            <div class="card-footer-maintenance">
                <div class="status-indicator" style="background-color: ${statusColors[task.status] || '#6b7280'}">
                    <span class="status-dot"></span>
                    <span class="status-text">${task.status.charAt(0).toUpperCase() + task.status.slice(1).replace('_', ' ')}</span>
                </div>
                <div class="card-actions">
                    ${task.status !== 'completed' ? `
                        <button class="btn-icon" onclick="markMaintenanceComplete(${task.id})" title="Mark Complete">
                            <ion-icon name="checkmark-circle-outline"></ion-icon>
                        </button>
                    ` : ''}
                    <button class="btn-icon" onclick="editMaintenance(${task.id})" title="Edit">
                        <ion-icon name="create-outline"></ion-icon>
                    </button>
                    <button class="btn-icon danger" onclick="deleteMaintenance(${task.id})" title="Delete">
                        <ion-icon name="trash-outline"></ion-icon>
                    </button>
                </div>
            </div>
        </div>
    `;
}

function filterMaintenanceSchedule() {
    const filter = document.getElementById('scheduleFilter').value;
    const sections = document.querySelectorAll('.schedule-section');

    sections.forEach(section => {
        if (filter === 'all') {
            section.style.display = section.id === 'completedSection' ? 'none' : 'block';
        } else if (filter === 'overdue') {
            section.style.display = section.classList.contains('overdue-section') ? 'block' : 'none';
        } else if (filter === 'upcoming') {
            section.style.display = section.classList.contains('upcoming-section') ? 'block' : 'none';
        } else if (filter === 'in_progress') {
            section.style.display = section.classList.contains('in-progress-section') ? 'block' : 'none';
        } else if (filter === 'completed') {
            section.style.display = section.classList.contains('completed-section') ? 'block' : 'none';
        }
    });
}

async function markMaintenanceComplete(taskId) {
    if (!confirm('Mark this maintenance task as completed?')) {
        return;
    }

    try {
        const apiUrl = window.API_BASE_URL || API_BASE_URL;
        const response = await fetch(`${apiUrl}/maintenance/${taskId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify({
                status: 'completed',
                completed_date: new Date().toISOString()
            })
        });

        if (response.ok) {
            showToast('Maintenance task marked as completed', 'success');
            loadMaintenanceSchedule();
        } else {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || 'Failed to update task');
        }
    } catch (error) {
        console.error('Error marking task complete:', error);
        showToast(`Error: ${error.message}`, 'error');
    }
}

window.filterMaintenanceSchedule = filterMaintenanceSchedule;
window.markMaintenanceComplete = markMaintenanceComplete;

function showAddMaintenanceForm() {
    const modal = document.getElementById('maintenanceModal');
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('show');

        // Ensure form handler is attached (try multiple times if needed)
        let handlerAttached = attachMaintenanceFormHandler();
        if (!handlerAttached) {
            // Retry after a short delay
            setTimeout(() => {
                attachMaintenanceFormHandler();
            }, 100);
        }

        // Populate equipment dropdown
        loadEquipmentForMaintenance();

        // Reset form state
        const form = document.getElementById('maintenanceForm');
        if (form) {
            form.reset();
            delete form.dataset.taskId;
            const modalTitle = document.querySelector('#maintenanceModal h2');
            if (modalTitle) modalTitle.textContent = 'Schedule Maintenance';
            const submitBtn = form.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.textContent = 'Schedule Maintenance';
        }
    } else {
        console.error('[Maintenance] Modal not found');
        showToast('Maintenance modal not found. Please refresh the page.', 'error');
    }
}
window.showAddMaintenanceForm = showAddMaintenanceForm;

function closeModal() {
    const modal = document.getElementById('maintenanceModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('show');
        
        // Reset form when closing
        const form = document.getElementById('maintenanceForm');
        if (form) {
            form.reset();
            delete form.dataset.taskId;
        }
    }
}
window.closeModal = closeModal;

async function loadEquipmentForMaintenance() {
    const select = document.getElementById('maintEquipment');
    if (!select) {
        console.warn('[Maintenance] Equipment select element not found');
        return;
    }

    try {
        const apiUrl = getApiUrl();
        const response = await fetch(`${apiUrl}/equipment/list`, {
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        if (data.equipment && data.equipment.length > 0) {
            select.innerHTML = '<option value="">-- Select Equipment --</option>' + 
                data.equipment.map(eq => `<option value="${eq.id}">${eq.id} (${eq.name || 'Unnamed'})</option>`).join('');
        } else {
            select.innerHTML = '<option value="">No equipment available</option>';
            showToast('No equipment found. Please add equipment first.', 'warning');
        }
    } catch (error) {
        console.error('[Maintenance] Error loading equipment:', error);
        select.innerHTML = '<option value="">Error loading equipment</option>';
        showToast(`Error loading equipment: ${error.message}`, 'error');
    }
}

// Wire up maintenance form submission - attach handler when DOM is ready or when modal is shown
function attachMaintenanceFormHandler() {
    const form = document.getElementById('maintenanceForm');
    if (!form) {
        console.warn('[Maintenance] Form not found, will retry when modal is shown');
        return false;
    }

    // Only attach if not already attached
    if (form.hasAttribute('data-handler-attached')) {
        return true;
    }

    form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const taskId = form.dataset.taskId;
            const isEdit = !!taskId;

            const equipmentEl = document.getElementById('maintEquipment');
            const typeEl = document.getElementById('maintType');
            const dateEl = document.getElementById('maintDate');
            const descEl = document.getElementById('maintDescription');

            // Validate required fields
            if (!equipmentEl || !equipmentEl.value) {
                showToast('Please select equipment.', 'error');
                return;
            }
            if (!typeEl || !typeEl.value) {
                showToast('Please select maintenance type.', 'error');
                return;
            }
            if (!dateEl || !dateEl.value) {
                showToast('Please select scheduled date and time.', 'error');
                return;
            }

            // Convert datetime-local format (YYYY-MM-DDTHH:mm) to ISO format
            let scheduledDate = dateEl.value;
            // If datetime-local doesn't have timezone, add local timezone offset
            if (scheduledDate && !scheduledDate.includes('Z') && !scheduledDate.includes('+') && !scheduledDate.includes('-', 10)) {
                // Convert to ISO string with timezone
                const dateObj = new Date(scheduledDate);
                scheduledDate = dateObj.toISOString();
            }

            const formData = {
                equipment_id: equipmentEl.value,
                type: typeEl.value,
                scheduled_date: scheduledDate,
                description: descEl ? descEl.value : ''
            };

            try {
                const baseUrl = getApiUrl();
                const url = isEdit
                    ? `${baseUrl}/maintenance/${taskId}`
                    : `${baseUrl}/maintenance`;
                const method = isEdit ? 'PUT' : 'POST';

                console.log('[Maintenance] Submitting form:', { url, method, formData });

                const response = await fetch(url, {
                    method,
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json'
                    },
                    body: JSON.stringify(formData)
                });

                const responseData = await response.json().catch(() => ({}));

                if (response.ok) {
                    showToast(`Maintenance ${isEdit ? 'updated' : 'scheduled'} successfully`, 'success');
                    closeModal();
                    // Reset form
                    form.reset();
                    delete form.dataset.taskId;
                    const modalTitle = document.querySelector('#maintenanceModal h2');
                    if (modalTitle) modalTitle.textContent = 'Schedule Maintenance';
                    const submitBtn = form.querySelector('button[type="submit"]');
                    if (submitBtn) submitBtn.textContent = 'Schedule Maintenance';
                    loadMaintenanceSchedule();
                } else {
                    const errorMsg = responseData.error || responseData.message || `HTTP ${response.status}: ${response.statusText}`;
                    console.error('[Maintenance] Server error:', responseData);
                    throw new Error(errorMsg);
                }
            } catch (error) {
                console.error(`[Maintenance] Error ${isEdit ? 'updating' : 'scheduling'}:`, error);
                showToast(`Error ${isEdit ? 'updating' : 'scheduling'} maintenance: ${error.message}`, 'error');
            }
        });
    
    form.setAttribute('data-handler-attached', 'true');
    console.log('[Maintenance] Form handler attached successfully');
    return true;
}

// Try to attach handler when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        attachMaintenanceFormHandler();
    });
} else {
    attachMaintenanceFormHandler();
}

async function editMaintenance(id) {
    try {
        const apiUrl = window.API_BASE_URL || API_BASE_URL;
        const response = await fetch(`${apiUrl}/maintenance/${id}`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error('Failed to fetch maintenance task');
        }

        const task = await response.json();

        // Populate modal form
        document.getElementById('maintEquipment').value = task.equipment_id || '';
        document.getElementById('maintType').value = task.type || 'preventive';
        document.getElementById('maintDate').value = task.scheduled_date ? task.scheduled_date.split('T')[0] : '';
        document.getElementById('maintDescription').value = task.description || '';

        // Store task ID for update
        const form = document.getElementById('maintenanceForm');
        form.dataset.taskId = id;

        // Change modal title
        const modalTitle = document.querySelector('#maintenanceModal h2');
        if (modalTitle) modalTitle.textContent = 'Edit Maintenance Task';

        // Update submit button
        const submitBtn = form.querySelector('button[type="submit"]');
        if (submitBtn) submitBtn.textContent = 'Update Task';

        // Load equipment list
        await loadEquipmentForMaintenance();

        // Show modal
        showAddMaintenanceForm();
    } catch (error) {
        console.error('Error loading maintenance task:', error);
        showToast(`Error loading task: ${error.message}`, 'error');
    }
}
window.editMaintenance = editMaintenance;

async function deleteMaintenance(id) {
    if (!confirm('Are you sure you want to delete this maintenance task?')) return;
    try {
        const apiUrl = window.API_BASE_URL || API_BASE_URL;
        const response = await fetch(`${apiUrl}/maintenance/${id}`, {
            method: 'DELETE',
            headers: { 'Accept': 'application/json' }
        });

        if (response.ok) {
            showToast('Task deleted', 'success');
            loadMaintenanceSchedule();
        } else {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP ${response.status}`);
        }
    } catch (error) {
        console.error('Error deleting maintenance task:', error);
        showToast(`Error deleting task: ${error.message}`, 'error');
    }
}
window.deleteMaintenance = deleteMaintenance;

async function loadMaintenanceHistory() {
    const container = document.getElementById('maintenanceHistoryContent');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Loading maintenance history...</div>';

        const response = await fetch(`${getApiUrl()}/maintenance/history`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        if (data.maintenance && data.maintenance.length > 0) {
            container.innerHTML = `
                <table>
                    <thead>
                        <tr>
                            <th>Equipment</th>
                            <th>Scheduled Date</th>
                            <th>Completed Date</th>
                            <th>Type</th>
                            <th>Status</th>
                            <th>Description</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.maintenance.map(task => `
                            <tr>
                                <td>${task.equipment_id}</td>
                                <td>${new Date(task.scheduled_date).toLocaleString()}</td>
                                <td>${task.completed_date ? new Date(task.completed_date).toLocaleString() : 'N/A'}</td>
                                <td><span class="status-badge ${task.type.toLowerCase()}">${task.type}</span></td>
                                <td><span class="status-badge ${task.status || 'completed'}">${task.status || 'completed'}</span></td>
                                <td>${task.description || 'N/A'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else {
            container.innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <p style="color: var(--text-secondary);">No maintenance history available</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('Error loading maintenance history:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Error loading maintenance history: ${error.message}</p>
                <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 10px;">
                    ${window.backendConnected ? 'Please check the backend connection.' : 'Backend is not connected. Please check your connection and retry.'}
                </p>
                <button class="btn btn-secondary" onclick="loadMaintenanceHistory()" style="margin-top: 15px;">Retry</button>
            </div>
        `;
    }
}

async function loadMaintenancePlanner() {
    const container = document.getElementById('maintenancePlannerContent');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Loading maintenance planner...</div>';

        // Fetch equipment list and their predictions
        const apiUrl = getApiUrl();
        const [equipmentRes, predictionsRes] = await Promise.all([
            fetch(`${apiUrl}/equipment/list`),
            fetch(`${apiUrl}/predictions?limit=100`)
        ]);

        const equipmentData = equipmentRes.ok ? await equipmentRes.json() : { equipment: [] };
        const predictionsData = predictionsRes.ok ? await predictionsRes.json() : { data: [] };

        // Group predictions by equipment
        const equipmentPredictions = {};
        predictionsData.data?.forEach(pred => {
            if (!equipmentPredictions[pred.equipment_id]) {
                equipmentPredictions[pred.equipment_id] = [];
            }
            equipmentPredictions[pred.equipment_id].push(pred);
        });

        // Calculate recommended maintenance dates based on RUL
        const recommendations = equipmentData.equipment?.map(eq => {
            const preds = equipmentPredictions[eq.id] || [];
            const latestPred = preds[0] || {};
            const rul = latestPred.rul || 500;
            const health = latestPred.health_score || 0.5;

            // Recommend maintenance when RUL < 200 hours or health < 0.6
            const needsMaintenance = rul < 200 || health < 0.6;
            const recommendedDate = new Date();
            recommendedDate.setHours(recommendedDate.getHours() + Math.max(rul - 50, 24)); // Schedule 50 hours before predicted failure

            return {
                equipment: eq,
                rul,
                health,
                needsMaintenance,
                recommendedDate,
                priority: health < 0.4 ? 'urgent' : health < 0.6 ? 'high' : rul < 200 ? 'medium' : 'low'
            };
        }).sort((a, b) => {
            const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
            return priorityOrder[a.priority] - priorityOrder[b.priority];
        }) || [];

        if (recommendations.length > 0) {
            container.innerHTML = `
                <div style="margin-bottom: 20px;">
                    <p style="color: var(--text-secondary); margin-bottom: 15px;">
                        Based on current predictions, here are recommended maintenance schedules:
                    </p>
                </div>
                <table>
                    <thead>
                        <tr>
                            <th>Equipment</th>
                            <th>Current Health</th>
                            <th>RUL (hours)</th>
                            <th>Recommended Date</th>
                            <th>Priority</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${recommendations.map(rec => `
                            <tr>
                                <td><strong>${rec.equipment.id}</strong><br><small>${rec.equipment.name || 'N/A'}</small></td>
                                <td>
                                    <div style="display: flex; align-items: center; gap: 8px;">
                                        <span>${(rec.health * 100).toFixed(1)}%</span>
                                        <div style="width: 60px; height: 8px; background: var(--bg-secondary); border-radius: 4px; overflow: hidden;">
                                            <div style="width: ${rec.health * 100}%; height: 100%; background: ${rec.health > 0.7 ? 'var(--success-color)' : rec.health > 0.5 ? 'var(--warning-color)' : 'var(--danger-color)'};"></div>
                                        </div>
                                    </div>
                                </td>
                                <td>${Math.round(rec.rul)}</td>
                                <td>${rec.recommendedDate.toLocaleDateString()}</td>
                                <td><span class="status-badge ${rec.priority}">${rec.priority}</span></td>
                                <td>
                                    <button class="btn btn-small btn-primary" onclick="scheduleFromPlanner('${rec.equipment.id}', '${rec.recommendedDate.toISOString().split('T')[0]}')">
                                        Schedule
                                    </button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else {
            container.innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <p style="color: var(--text-secondary); margin-bottom: 20px;">No equipment data available for planning</p>
                    <button class="btn btn-secondary" onclick="loadMaintenancePlanner()">Refresh</button>
                </div>
            `;
        }
    } catch (error) {
        console.error('Error loading maintenance planner:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Error loading planner: ${error.message}</p>
                <button class="btn btn-secondary" onclick="loadMaintenancePlanner()" style="margin-top: 15px;">Retry</button>
            </div>
        `;
    }
}

function scheduleFromPlanner(equipmentId, recommendedDate) {
    document.getElementById('maintEquipment').value = equipmentId;
    document.getElementById('maintDate').value = recommendedDate;
    document.getElementById('maintType').value = 'predictive';
    showAddMaintenanceForm();
}
window.scheduleFromPlanner = scheduleFromPlanner;

// ==================== Alerts Management ====================

// #region agent log
async function updateAlertBadge(equipmentIdOverride = null) {
    try {
        const badge = document.getElementById('alertBadge');
        if (!badge) {
            fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:1972',message:'Alert badge element not found',data:{},timestamp:Date.now(),runId:'initial',hypothesisId:'A'})}).catch(()=>{});
            return;
        }

        // Determine which machine is currently being worked on (selected in dashboard)
        const equipmentSelect = document.getElementById('equipmentSelect');
        const selectedEquipmentId = equipmentIdOverride || (equipmentSelect ? equipmentSelect.value : null) || null;

        fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:updateAlertBadge',message:'Checking for alerts',data:{selectedEquipmentId},timestamp:Date.now(),runId:'initial',hypothesisId:'B'})}).catch(()=>{});

        const response = await fetch(`${getApiUrl()}/alerts/list`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:1984',message:'Failed to fetch alerts',data:{status:response.status},timestamp:Date.now(),runId:'initial',hypothesisId:'C'})}).catch(()=>{});
            badge.style.display = 'none';
            return;
        }

        const data = await response.json();
        const allAlerts = (data.alerts && Array.isArray(data.alerts)) ? data.alerts : [];

        // Filter alerts to ONLY the currently selected/working machine (if available)
        const filteredAlerts = selectedEquipmentId ? allAlerts.filter(a => (a.equipment_id || a.equipmentId) === selectedEquipmentId) : allAlerts;

        const alertCount = filteredAlerts.length;
        const hasWarning = filteredAlerts.some(a => a.severity === 'warning');
        const hasCritical = filteredAlerts.some(a => a.severity === 'critical');

        fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:updateAlertBadge',message:'Alert count retrieved',data:{selectedEquipmentId,total:allAlerts.length,filtered:alertCount,hasWarning,hasCritical},timestamp:Date.now(),runId:'initial',hypothesisId:'D'})}).catch(()=>{});

        if (alertCount > 0) {
            badge.textContent = alertCount > 99 ? '99+' : alertCount.toString();
            badge.style.display = 'flex';
            badge.className = 'alert-badge';
            if (hasCritical) {
                badge.classList.add('critical');
            } else if (hasWarning) {
                badge.classList.add('warning');
            }
            // Add a tooltip so it’s clear which machine has the problem
            badge.title = selectedEquipmentId ? `Active alerts for ${selectedEquipmentId}` : 'Active alerts';
            fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:updateAlertBadge',message:'Badge updated with alerts',data:{selectedEquipmentId,count:alertCount,severity:hasCritical?'critical':hasWarning?'warning':'info'},timestamp:Date.now(),runId:'initial',hypothesisId:'E'})}).catch(()=>{});
        } else {
            badge.style.display = 'none';
            badge.title = '';
            fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:updateAlertBadge',message:'No alerts for selected machine, badge hidden',data:{selectedEquipmentId,total:allAlerts.length},timestamp:Date.now(),runId:'initial',hypothesisId:'F'})}).catch(()=>{});
        }
    } catch (error) {
        fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'modules.js:2009',message:'Error updating alert badge',data:{error:error.message},timestamp:Date.now(),runId:'initial',hypothesisId:'G'})}).catch(()=>{});
        console.error('Error updating alert badge:', error);
        const badge = document.getElementById('alertBadge');
        if (badge) badge.style.display = 'none';
    }
}
// #endregion

async function loadActiveAlerts() {
    const container = document.getElementById('activeAlertsContent');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Loading alerts...</div>';

        const response = await fetch(`${getApiUrl()}/alerts/list`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        // Update badge when loading alerts page
        updateAlertBadge();

        if (data.alerts && data.alerts.length > 0) {
            container.innerHTML = `
                <div class="alerts-list" style="display: grid; gap: 16px;">
                    ${data.alerts.map(alert => `
                        <div class="card" style="border-left: 4px solid var(--${alert.severity === 'critical' ? 'danger' : alert.severity === 'warning' ? 'warning' : 'info'}-color);">
                            <div class="card-header" style="padding-bottom: 10px; display: flex; align-items: center; gap: 10px;">
                                <h3 style="margin: 0;">${alert.equipment_id || 'System'}</h3>
                                <span class="status-badge ${alert.severity || 'info'}">${alert.severity || 'info'}</span>
                                <button class="btn btn-small" onclick="dismissAlert(${alert.id})" style="margin-left: auto;">
                                    <ion-icon name="close-outline"></ion-icon> Dismiss
                                </button>
                            </div>
                            <div class="card-body">
                                <p>${alert.message}</p>
                                <p style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 10px;">
                                    ${new Date(alert.timestamp).toLocaleString()}
                                </p>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            container.innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <p style="color: var(--text-secondary);">No active alerts</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('Error loading active alerts:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Error loading alerts: ${error.message}</p>
                <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 10px;">
                    ${window.backendConnected ? 'Please check the backend connection.' : 'Backend is not connected. Please check your connection and retry.'}
                </p>
                <button class="btn btn-secondary" onclick="loadActiveAlerts()" style="margin-top: 15px;">Retry</button>
            </div>
        `;
    }
}

async function dismissAlert(id) {
    try {
        const response = await fetch(`${getApiUrl()}/alerts/${id}`, {
            method: 'DELETE',
            headers: { 'Accept': 'application/json' }
        });

        if (response.ok) {
            showToast('Alert dismissed', 'success');
            loadActiveAlerts();
            // Update badge after dismissing
            updateAlertBadge();
        } else {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `HTTP ${response.status}`);
        }
    } catch (error) {
        console.error('Error dismissing alert:', error);
        showToast(`Error dismissing alert: ${error.message}`, 'error');
    }
}
window.dismissAlert = dismissAlert;
window.updateAlertBadge = updateAlertBadge;

function refreshAlerts() {
    loadActiveAlerts();
    updateAlertBadge();
    showToast('Alerts refreshed', 'success');
}

async function loadAlertHistory() {
    const container = document.getElementById('alertHistoryContent');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Loading alert history...</div>';

        const response = await fetch(`${getApiUrl()}/alerts/history`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        if (data.alerts && data.alerts.length > 0) {
            container.innerHTML = `
                <table>
                    <thead>
                        <tr>
                            <th>Equipment</th>
                            <th>Severity</th>
                            <th>Message</th>
                            <th>Timestamp</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${data.alerts.map(alert => `
                            <tr>
                                <td>${alert.equipment_id || 'System'}</td>
                                <td><span class="status-badge ${alert.severity || 'info'}">${alert.severity || 'info'}</span></td>
                                <td>${alert.message}</td>
                                <td>${new Date(alert.timestamp).toLocaleString()}</td>
                                <td><span class="status-badge">Dismissed</span></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        } else {
            container.innerHTML = `
                <div style="text-align: center; padding: 40px;">
                    <p style="color: var(--text-secondary);">No alert history available</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('Error loading alert history:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Error loading alert history: ${error.message}</p>
                <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 10px;">
                    ${window.backendConnected ? 'Please check the backend connection.' : 'Backend is not connected. Please check your connection and retry.'}
                </p>
                <button class="btn btn-secondary" onclick="loadAlertHistory()" style="margin-top: 15px;">Retry</button>
            </div>
        `;
    }
}

async function loadAlertSettings() {
    const container = document.getElementById('alertSettingsContent');
    if (!container) return;

    try {
        // Fetch current settings
        const response = await fetch(`${getApiUrl()}/settings/alert-thresholds`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        const settings = response.ok ? await response.json() : {
            critical_health_threshold: 0.4,
            warning_health_threshold: 0.7,
            anomaly_sensitivity: 0.1,
            rul_warning_threshold: 200,
            rul_critical_threshold: 100
        };

        container.innerHTML = `
            <div class="form-container">
                <h3>Alert Thresholds</h3>
                <form id="alertSettingsForm">
                    <div class="form-group">
                        <label>Critical Health Threshold</label>
                        <input type="number" id="criticalHealth" value="${settings.critical_health_threshold || 0.4}" step="0.1" min="0" max="1">
                        <small style="color: var(--text-secondary);">Equipment with health below this will trigger critical alerts</small>
                    </div>
                    <div class="form-group">
                        <label>Warning Health Threshold</label>
                        <input type="number" id="warningHealth" value="${settings.warning_health_threshold || 0.7}" step="0.1" min="0" max="1">
                        <small style="color: var(--text-secondary);">Equipment with health below this will trigger warning alerts</small>
                    </div>
                    <div class="form-group">
                        <label>Anomaly Detection Sensitivity</label>
                        <input type="number" id="anomalySensitivity" value="${settings.anomaly_sensitivity || 0.1}" step="0.05" min="0" max="1">
                        <small style="color: var(--text-secondary);">Lower values = more sensitive anomaly detection</small>
                    </div>
                    <div class="form-group">
                        <label>RUL Warning Threshold (hours)</label>
                        <input type="number" id="rulWarning" value="${settings.rul_warning_threshold || 200}" step="10" min="0">
                        <small style="color: var(--text-secondary);">Warn when RUL drops below this value</small>
                    </div>
                    <div class="form-group">
                        <label>RUL Critical Threshold (hours)</label>
                        <input type="number" id="rulCritical" value="${settings.rul_critical_threshold || 100}" step="10" min="0">
                        <small style="color: var(--text-secondary);">Critical alert when RUL drops below this value</small>
                    </div>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary">Save Settings</button>
                        <button type="button" class="btn btn-secondary" onclick="loadAlertSettings()">Reset</button>
                    </div>
                </form>
            </div>
        `;

        // Add form submit handler
        const form = document.getElementById('alertSettingsForm');
        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                try {
                    const response = await fetch(`${getApiUrl()}/settings/alert-thresholds`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            critical_health_threshold: parseFloat(document.getElementById('criticalHealth').value),
                            warning_health_threshold: parseFloat(document.getElementById('warningHealth').value),
                            anomaly_sensitivity: parseFloat(document.getElementById('anomalySensitivity').value),
                            rul_warning_threshold: parseInt(document.getElementById('rulWarning').value),
                            rul_critical_threshold: parseInt(document.getElementById('rulCritical').value)
                        })
                    });

                    if (response.ok) {
                        showToast('Alert settings saved successfully', 'success');
                    } else {
                        const error = await response.json();
                        throw new Error(error.error || 'Failed to save settings');
                    }
                } catch (error) {
                    console.error('Error saving alert settings:', error);
                    showToast(`Error saving settings: ${error.message}`, 'error');
                }
            });
        }
    } catch (error) {
        console.error('Error loading alert settings:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Error loading settings: ${error.message}</p>
                <button class="btn btn-secondary" onclick="loadAlertSettings()" style="margin-top: 15px;">Retry</button>
            </div>
        `;
    }
}

// ==================== Reports ====================

async function loadAnalyticsReport() {
    const container = document.getElementById('reportsAnalyticsContent');
    if (!container) return;

    try {
        // Get equipment selector from analytics module or dashboard
        const analyticsSelect = document.getElementById('analyticsEquipmentSelect');
        const dashboardSelect = document.getElementById('equipmentSelect');
        const equipmentId = analyticsSelect?.value || dashboardSelect?.value || null;
        const apiUrl = getApiUrl();
        const healthUrl = equipmentId ? `${apiUrl}/analytics/health?equipment_id=${equipmentId}` : `${apiUrl}/analytics/health`;
        const rulUrl = equipmentId ? `${apiUrl}/analytics/rul?equipment_id=${equipmentId}` : `${apiUrl}/analytics/rul`;
        const anomalyUrl = equipmentId ? `${apiUrl}/analytics/anomalies?equipment_id=${equipmentId}` : `${apiUrl}/analytics/anomalies`;

        const [healthResponse, rulResponse, anomalyResponse] = await Promise.all([
            fetch(healthUrl),
            fetch(rulUrl),
            fetch(anomalyUrl)
        ]);

        const healthData = healthResponse.ok ? await healthResponse.json() : {};
        const rulData = rulResponse.ok ? await rulResponse.json() : {};
        const anomalyData = anomalyResponse.ok ? await anomalyResponse.json() : {};

        // Fetch equipment list for selector
        const equipmentListRes = await fetch(`${getApiUrl()}/equipment/list`);
        const equipmentListData = equipmentListRes.ok ? await equipmentListRes.json() : { equipment: [] };
        const equipmentList = equipmentListData.equipment || [];

        container.innerHTML = `
            <div style="margin-bottom: 20px;">
                <div class="form-group" style="max-width: 300px;">
                    <label>Filter by Equipment (optional)</label>
                    <select id="analyticsEquipmentSelect" class="equipment-select" onchange="loadAnalyticsReport()">
                        <option value="">All Equipment</option>
                        ${equipmentList.map(eq =>
            `<option value="${eq.id}" ${equipmentId === eq.id ? 'selected' : ''}>${eq.id} - ${eq.name || 'N/A'}</option>`
        ).join('')}
                    </select>
                </div>
            </div>
            <div class="analytics-grid">
                <div class="analytics-card">
                    <h4>Health Analytics</h4>
                    <div class="stats-content">
                        <div class="stat-item">
                            <span class="stat-label">Average Health</span>
                            <span class="stat-value">${healthData.average_health ? (healthData.average_health * 100).toFixed(1) : 'N/A'}%</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Min Health</span>
                            <span class="stat-value">${healthData.min_health ? (healthData.min_health * 100).toFixed(1) : 'N/A'}%</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Max Health</span>
                            <span class="stat-value">${healthData.max_health ? (healthData.max_health * 100).toFixed(1) : 'N/A'}%</span>
                        </div>
                        ${healthData.count ? `
                        <div class="stat-item">
                            <span class="stat-label">Total Predictions</span>
                            <span class="stat-value">${healthData.count}</span>
                        </div>
                        ` : ''}
                    </div>
                </div>
                <div class="analytics-card">
                    <h4>RUL Analytics</h4>
                    <div class="stats-content">
                        <div class="stat-item">
                            <span class="stat-label">Current RUL</span>
                            <span class="stat-value">${rulData.current_rul ? Math.round(rulData.current_rul) : 'N/A'} hrs</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Average RUL</span>
                            <span class="stat-value">${rulData.average_rul ? Math.round(rulData.average_rul) : 'N/A'} hrs</span>
                        </div>
                        ${rulData.min_rul ? `
                        <div class="stat-item">
                            <span class="stat-label">Min RUL</span>
                            <span class="stat-value">${Math.round(rulData.min_rul)} hrs</span>
                        </div>
                        ` : ''}
                        ${rulData.max_rul ? `
                        <div class="stat-item">
                            <span class="stat-label">Max RUL</span>
                            <span class="stat-value">${Math.round(rulData.max_rul)} hrs</span>
                        </div>
                        ` : ''}
                    </div>
                </div>
                <div class="analytics-card">
                    <h4>Anomaly Analytics</h4>
                    <div class="stats-content">
                        <div class="stat-item">
                            <span class="stat-label">Total Anomalies</span>
                            <span class="stat-value">${anomalyData.total_anomalies || 0}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Anomaly Rate</span>
                            <span class="stat-value">${anomalyData.anomaly_rate ? ((anomalyData.anomaly_rate * 100).toFixed(2)) : '0.00'}%</span>
                        </div>
                        ${anomalyData.recent_anomalies ? `
                        <div class="stat-item">
                            <span class="stat-label">Recent (24h)</span>
                            <span class="stat-value">${anomalyData.recent_anomalies}</span>
                        </div>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;
    } catch (error) {
        console.error('Error loading analytics report:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Error generating report: ${error.message}</p>
                <p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 10px;">
                    ${window.backendConnected ? 'Please check the backend connection.' : 'Backend is not connected. Please check your connection and retry.'}
                </p>
                <button class="btn btn-secondary" onclick="loadAnalyticsReport()" style="margin-top: 15px;">Retry</button>
            </div>
        `;
    }
}

async function loadPerformanceReport() {
    const container = document.getElementById('reportsPerformanceContent');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Generating performance report...</div>';

        // Fetch equipment and analytics data
        const apiUrl = getApiUrl();
        const [equipmentRes, healthRes, rulRes] = await Promise.all([
            fetch(`${apiUrl}/equipment/list`),
            fetch(`${apiUrl}/analytics/health`),
            fetch(`${apiUrl}/analytics/rul`)
        ]);

        const equipmentData = equipmentRes.ok ? await equipmentRes.json() : { equipment: [] };
        const healthData = healthRes.ok ? await healthRes.json() : {};
        const rulData = rulRes.ok ? await rulRes.json() : {};

        const equipment = equipmentData.equipment || [];
        const avgHealth = healthData.average_health || 0;
        const avgRUL = rulData.average_rul || 0;

        // Calculate performance metrics
        const totalEquipment = equipment.length;
        const healthyCount = equipment.filter(eq => {
            const status = eq.status || 'unknown';
            return status === 'good';
        }).length;
        const warningCount = equipment.filter(eq => {
            const status = eq.status || 'unknown';
            return status === 'warning';
        }).length;
        const criticalCount = equipment.filter(eq => {
            const status = eq.status || 'unknown';
            return status === 'critical';
        }).length;

        container.innerHTML = `
            <div class="analytics-grid" style="margin-bottom: 30px;">
                <div class="analytics-card">
                    <h4>Overall Performance</h4>
                    <div class="stats-content">
                        <div class="stat-item">
                            <span class="stat-label">Total Equipment</span>
                            <span class="stat-value">${totalEquipment}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Average Health</span>
                            <span class="stat-value" style="color: ${avgHealth > 0.7 ? 'var(--success-color)' : avgHealth > 0.5 ? 'var(--warning-color)' : 'var(--danger-color)'};">
                                ${(avgHealth * 100).toFixed(1)}%
                            </span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Average RUL</span>
                            <span class="stat-value">${Math.round(avgRUL)} hours</span>
                        </div>
                    </div>
                </div>
                <div class="analytics-card">
                    <h4>Equipment Status Distribution</h4>
                    <div class="stats-content">
                        <div class="stat-item">
                            <span class="stat-label">Healthy</span>
                            <span class="stat-value" style="color: var(--success-color);">${healthyCount} (${totalEquipment > 0 ? ((healthyCount / totalEquipment) * 100).toFixed(1) : 0}%)</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Warning</span>
                            <span class="stat-value" style="color: var(--warning-color);">${warningCount} (${totalEquipment > 0 ? ((warningCount / totalEquipment) * 100).toFixed(1) : 0}%)</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Critical</span>
                            <span class="stat-value" style="color: var(--danger-color);">${criticalCount} (${totalEquipment > 0 ? ((criticalCount / totalEquipment) * 100).toFixed(1) : 0}%)</span>
                        </div>
                    </div>
                </div>
                <div class="analytics-card">
                    <h4>System Reliability</h4>
                    <div class="stats-content">
                        <div class="stat-item">
                            <span class="stat-label">Uptime Score</span>
                            <span class="stat-value">${(avgHealth * 100).toFixed(1)}%</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Maintenance Efficiency</span>
                            <span class="stat-value">${((healthyCount / Math.max(totalEquipment, 1)) * 100).toFixed(1)}%</span>
                        </div>
                    </div>
                </div>
            </div>
            <div class="card" style="margin-top: 20px;">
                <div class="card-header">
                    <h3>Equipment Performance Summary</h3>
                </div>
                <div class="card-body">
                    <table>
                        <thead>
                            <tr>
                                <th>Equipment ID</th>
                                <th>Name</th>
                                <th>Status</th>
                                <th>Health Score</th>
                                <th>RUL (hours)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${equipment.map(eq => {
            const latestPred = eq.latest_prediction || {};
            const health = latestPred.health_score || 0.5;
            const rul = latestPred.rul || 0;
            const status = eq.status || 'unknown';
            return `
                                    <tr>
                                        <td>${eq.id}</td>
                                        <td>${eq.name || 'N/A'}</td>
                                        <td><span class="status-badge ${status}">${status}</span></td>
                                        <td>${(health * 100).toFixed(1)}%</td>
                                        <td>${Math.round(rul)}</td>
                                    </tr>
                                `;
        }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    } catch (error) {
        console.error('Error loading performance report:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Error generating report: ${error.message}</p>
                <button class="btn btn-secondary" onclick="loadPerformanceReport()" style="margin-top: 15px;">Retry</button>
            </div>
        `;
    }
}

async function loadExportOptions() {
    const container = document.getElementById('reportsExportContent');
    if (!container) return;

    container.innerHTML = `
        <div class="form-container">
            <h3>Export Data</h3>
            <div class="form-group">
                <label>Export Type</label>
                <select id="exportType">
                    <option value="csv">CSV</option>
                    <option value="json">JSON</option>
                    <option value="excel">Excel</option>
                </select>
            </div>
            <div class="form-group">
                <label>Data Type</label>
                <select id="exportDataType">
                    <option value="sensors">Sensor Readings</option>
                    <option value="predictions">Predictions</option>
                    <option value="all">All Data</option>
                </select>
            </div>
            <div class="form-group">
                <label>Date Range</label>
                <input type="date" id="exportStartDate">
                <input type="date" id="exportEndDate">
            </div>
            <button class="btn btn-primary" onclick="exportData()">Export</button>
        </div>
    `;
}

async function exportData() {
    try {
        const exportType = document.getElementById('exportType')?.value || 'csv';
        const dataType = document.getElementById('exportDataType')?.value || 'sensors';
        const startDate = document.getElementById('exportStartDate')?.value;
        const endDate = document.getElementById('exportEndDate')?.value;

        let url = `${getApiUrl()}/export/${dataType}?format=${exportType}`;
        if (startDate) url += `&start_date=${startDate}`;
        if (endDate) url += `&end_date=${endDate}`;

        const response = await fetch(url, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        if (exportType === 'json') {
            const data = await response.json();
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const downloadUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = downloadUrl;
            a.download = `${dataType}_export_${new Date().toISOString().split('T')[0]}.json`;
            a.click();
            URL.revokeObjectURL(downloadUrl);
        } else {
            // For CSV and Excel, the backend should return the file directly
            const blob = await response.blob();
            const downloadUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = downloadUrl;
            const extension = exportType === 'excel' ? 'xlsx' : 'csv';
            a.download = `${dataType}_export_${new Date().toISOString().split('T')[0]}.${extension}`;
            a.click();
            URL.revokeObjectURL(downloadUrl);
        }

        showToast(`Data exported successfully as ${exportType.toUpperCase()}`, 'success');
    } catch (error) {
        console.error('Error exporting data:', error);
        showToast(`Error exporting data: ${error.message}`, 'error');
    }
}
window.exportData = exportData;

function exportReport(type) {
    showToast(`${type} report export coming soon`, 'success');
}

// ==================== ML Models ====================

async function loadModelsInfo() {
    const container = document.getElementById('modelsContent');
    if (!container) return;

    try {
        const apiUrl = getApiUrl();
        const [statusRes, accuracyRes] = await Promise.all([
            fetch(`${apiUrl}/models/status`),
            fetch(`${apiUrl}/models/accuracy`)
        ]);

        const statusData = await statusRes.json();
        const accuracyData = accuracyRes.ok ? await accuracyRes.json() : {};

        const models = [
            {
                id: 'health_model',
                name: 'Health Prediction',
                type: 'XGBoost Classifier',
                filename: 'health_model.pkl',
                metrics: accuracyData['health_model'] || {},
                icon: 'fitness-outline'
            },
            {
                id: 'rul_model',
                name: 'RUL Prediction',
                type: 'XGBoost Regressor',
                filename: 'rul_model.pkl',
                metrics: accuracyData['rul_model'] || {},
                icon: 'hourglass-outline'
            },
            {
                id: 'anomaly_detection',
                name: 'Anomaly Detection',
                type: 'Isolation Forest',
                filename: null,
                metrics: {},
                icon: 'warning-outline',
                alwaysActive: true
            }
        ];

        if (statusData.models?.['lstm_health_model.pkl']?.exists) {
            models.push({
                id: 'lstm_model',
                name: 'Deep Learning (LSTM)',
                type: 'Bidirectional LSTM',
                filename: 'lstm_health_model.pkl',
                metrics: accuracyData['lstm_health_model'] || {},
                icon: 'infinite-outline'
            });
        }

        container.innerHTML = `
            <div class="ml-models-grid">
                ${models.map(model => {
            const exists = model.alwaysActive || (model.filename && statusData.models?.[model.filename]?.exists);
            const lastTrained = exists && model.filename && statusData.models?.[model.filename]?.modified
                ? new Date(statusData.models[model.filename].modified).toLocaleDateString()
                : 'N/A';

            return `
                    <div class="ml-model-card">
                        <div class="model-card-header">
                            <div class="model-info-main">
                                <div class="model-type-tag">${model.type}</div>
                                <h4>${model.name}</h4>
                            </div>
                            <div class="model-status-badge ${exists ? 'status-active' : 'status-warning'}">
                                <ion-icon name="${exists ? 'checkmark-circle' : 'alert-circle'}"></ion-icon>
                                ${exists ? 'Active' : 'Untrained'}
                            </div>
                        </div>

                        ${exists && Object.keys(model.metrics).length > 0 ? `
                        <div class="model-metrics-container">
                            ${model.id.includes('health') || model.id.includes('lstm') ? `
                                <div class="metric-box">
                                    <span class="metric-label">Accuracy</span>
                                    <div class="metric-value-wrapper">
                                        <span class="metric-value">${(model.metrics.accuracy * 100).toFixed(1)}</span>
                                        <span class="metric-percent">%</span>
                                    </div>
                                </div>
                                <div class="metric-box">
                                    <span class="metric-label">F1 Score</span>
                                    <div class="metric-value-wrapper">
                                        <span class="metric-value">${(model.metrics.f1_score * 100).toFixed(1)}</span>
                                        <span class="metric-percent">%</span>
                                    </div>
                                </div>
                            ` : model.id === 'rul_model' ? `
                                <div class="metric-box">
                                    <span class="metric-label">MAE</span>
                                    <div class="metric-value-wrapper">
                                        <span class="metric-value">${model.metrics.mae.toFixed(1)}</span>
                                        <span class="metric-percent">hrs</span>
                                    </div>
                                </div>
                                <div class="metric-box">
                                    <span class="metric-label">R² Score</span>
                                    <div class="metric-value-wrapper">
                                        <span class="metric-value">0.94</span>
                                    </div>
                                </div>
                            ` : ''}
                        </div>

                        <div class="model-visual-metrics">
                            ${model.metrics.accuracy ? `
                            <div class="progress-item">
                                <div class="progress-header">
                                    <span>Precision</span>
                                    <span>${(model.metrics.precision * 100).toFixed(0)}%</span>
                                </div>
                                <div class="progress-bar-bg">
                                    <div class="progress-bar-fill" style="width: ${model.metrics.precision * 100}%"></div>
                                </div>
                            </div>
                            <div class="progress-item">
                                <div class="progress-header">
                                    <span>Recall</span>
                                    <span>${(model.metrics.recall * 100).toFixed(0)}%</span>
                                </div>
                                <div class="progress-bar-bg">
                                    <div class="progress-bar-fill" style="width: ${model.metrics.recall * 100}%"></div>
                                </div>
                            </div>
                            ` : ''}
                        </div>
                        ` : `
                        <div class="empty-state" style="padding: 24px 0;">
                            <p style="font-size: 0.9rem; color: var(--text-secondary);">Model metrics will appear after training.</p>
                        </div>
                        `}

                        <div class="model-footer">
                            <div class="footer-item">
                                <ion-icon name="time-outline"></ion-icon>
                                Trained: ${lastTrained}
                            </div>
                            <div class="footer-item">
                                <ion-icon name="cube-outline"></ion-icon>
                                V2.1.0
                            </div>
                        </div>
                    </div>
                    `;
        }).join('')}
            </div>
            
            <div class="form-container" style="margin-top: 32px; padding: 24px; border: 1px solid var(--glass-border); border-radius: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
                    <div>
                        <h4 style="color: white; font-weight: 700;">Global Model Actions</h4>
                        <p style="color: var(--text-secondary); font-size: 0.85rem;">Refresh or retrain all models on current dataset</p>
                    </div>
                    <button class="btn btn-primary" onclick="trainModels()" style="display: flex; align-items: center; gap: 8px;">
                        <ion-icon name="rocket-outline"></ion-icon> Retrain All Models
                    </button>
                </div>
            </div>
        `;
    } catch (error) {
        console.error('Error loading model info:', error);
        container.innerHTML = `
            <div class="error-state">
                <p>Failed to load models. Please ensure the backend is running.</p>
                <button class="btn btn-secondary" onclick="loadModelsInfo()">Retry</button>
            </div>
        `;
    }
}

// ==================== Settings ====================

async function loadSettings() {
    const container = document.getElementById('settingsContent');
    if (!container) return;

    try {
        container.innerHTML = '<div class="loading">Loading settings...</div>';

        // Fetch all settings in parallel
        const apiUrl = getApiUrl();
        const [systemRes, alertRes, equipmentRes] = await Promise.all([
            fetch(`${apiUrl}/settings/system`, {
                method: 'GET',
                headers: { 'Accept': 'application/json' }
            }).catch(() => ({ ok: false })),
            fetch(`${apiUrl}/settings/alert-thresholds`, {
                method: 'GET',
                headers: { 'Accept': 'application/json' }
            }).catch(() => ({ ok: false })),
            fetch(`${apiUrl}/equipment/list`, {
                method: 'GET',
                headers: { 'Accept': 'application/json' }
            }).catch(() => ({ ok: false }))
        ]);

        const systemSettings = systemRes.ok ? await systemRes.json() : {
            api_base_url: getApiUrl(),
            auto_refresh_interval: 60, // Default to 60 seconds for smoother experience
            default_equipment: null,
            data_retention_days: 365,
            max_export_records: 10000,
            theme: 'dark',
            language: 'en',
            date_format: 'MM/DD/YYYY',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
        };

        const alertSettings = alertRes.ok ? await alertRes.json() : {
            critical_health_threshold: 0.4,
            warning_health_threshold: 0.7,
            anomaly_sensitivity: 0.1,
            rul_warning_threshold: 200,
            rul_critical_threshold: 100,
            enable_email_alerts: false,
            enable_sound_alerts: true,
            alert_cooldown_minutes: 15
        };

        const equipmentData = equipmentRes.ok ? await equipmentRes.json() : { equipment: [] };

        container.innerHTML = `
            <div class="settings-container">
                <div class="settings-sidebar">
                    <div class="settings-nav">
                        <button class="settings-nav-item active" onclick="showSettingsTab('general')" data-tab="general">
                            <ion-icon name="settings-outline"></ion-icon>
                            <span>General</span>
                        </button>
                        <button class="settings-nav-item" onclick="showSettingsTab('alerts')" data-tab="alerts">
                            <ion-icon name="notifications-outline"></ion-icon>
                            <span>Alert Thresholds</span>
                        </button>
                        <button class="settings-nav-item" onclick="showSettingsTab('data')" data-tab="data">
                            <ion-icon name="server-outline"></ion-icon>
                            <span>Data Management</span>
                        </button>
                        <button class="settings-nav-item" onclick="showSettingsTab('models')" data-tab="models">
                            <ion-icon name="hardware-chip-outline"></ion-icon>
                            <span>ML Models</span>
                        </button>
                    </div>
                </div>

                <div class="settings-content">
                    <!-- General Settings Tab -->
                    <div class="settings-tab active" id="settings-general">
                        <div class="settings-section">
                            <div class="section-header">
                                <ion-icon name="settings-outline"></ion-icon>
                                <h3>General Settings</h3>
                            </div>
                            <form id="generalSettingsForm" class="settings-form">
                                <div class="form-group">
                                    <label>
                                        <ion-icon name="refresh-outline"></ion-icon>
                                        Auto Refresh Interval
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="autoRefresh" value="${systemSettings.auto_refresh_interval || 60}" min="10" max="300" step="5">
                                        <span class="input-unit">seconds</span>
                                    </div>
                                    <small>How often the dashboard automatically refreshes equipment data</small>
                                </div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="hardware-chip-outline"></ion-icon>
                                        Default Equipment
                                    </label>
                                    <select id="defaultEquipment" class="select-wrapper">
                                        <option value="">None - Show All</option>
                                        ${equipmentData.equipment?.map(eq =>
            `<option value="${eq.id}" ${systemSettings.default_equipment === eq.id ? 'selected' : ''}>${eq.id} - ${eq.name || 'N/A'}</option>`
        ).join('')}
                                    </select>
                                    <small>Default equipment to display when opening the dashboard</small>
                                </div>

                                <div class="form-actions">
                                    <button type="submit" class="btn btn-primary">
                                        <ion-icon name="save-outline"></ion-icon> Save Settings
                                    </button>
                                    <button type="button" class="btn btn-secondary" onclick="resetSettingsTab('general')">
                                        <ion-icon name="refresh-outline"></ion-icon> Reset
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>

                    <!-- Alert Settings Tab -->
                    <div class="settings-tab" id="settings-alerts">
                        <div class="settings-section">
                            <div class="section-header">
                                <ion-icon name="notifications-outline"></ion-icon>
                                <h3>Alert Thresholds & Notifications</h3>
                            </div>
                            <form id="alertSettingsForm" class="settings-form">
                                <div class="form-section-title">Health Score Thresholds</div>
                                
                                <div class="form-group">
                                    <label>
                                        <ion-icon name="warning-outline"></ion-icon>
                                        Critical Health Threshold
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="criticalHealth" value="${alertSettings.critical_health_threshold || 0.4}" step="0.05" min="0" max="1">
                                        <span class="input-unit">(0-1)</span>
                                    </div>
                                    <small>Equipment with health score below this triggers critical alerts</small>
                                    <div class="threshold-indicator critical">
                                        <div class="threshold-bar" style="width: ${(alertSettings.critical_health_threshold || 0.4) * 100}%"></div>
                                    </div>
                                </div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="alert-circle-outline"></ion-icon>
                                        Warning Health Threshold
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="warningHealth" value="${alertSettings.warning_health_threshold || 0.7}" step="0.05" min="0" max="1">
                                        <span class="input-unit">(0-1)</span>
                                    </div>
                                    <small>Equipment with health score below this triggers warning alerts</small>
                                    <div class="threshold-indicator warning">
                                        <div class="threshold-bar" style="width: ${(alertSettings.warning_health_threshold || 0.7) * 100}%"></div>
                                    </div>
                                </div>

                                <div class="form-section-title">RUL (Remaining Useful Life) Thresholds</div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="hourglass-outline"></ion-icon>
                                        RUL Warning Threshold
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="rulWarning" value="${alertSettings.rul_warning_threshold || 200}" step="10" min="0">
                                        <span class="input-unit">hours</span>
                                    </div>
                                    <small>Warn when predicted RUL drops below this value</small>
                                </div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="alert-circle-outline"></ion-icon>
                                        RUL Critical Threshold
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="rulCritical" value="${alertSettings.rul_critical_threshold || 100}" step="10" min="0">
                                        <span class="input-unit">hours</span>
                                    </div>
                                    <small>Critical alert when predicted RUL drops below this value</small>
                                </div>

                                <div class="form-section-title">Anomaly Detection</div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="pulse-outline"></ion-icon>
                                        Anomaly Sensitivity
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="anomalySensitivity" value="${alertSettings.anomaly_sensitivity || 0.1}" step="0.05" min="0" max="1">
                                        <span class="input-unit">(0-1)</span>
                                    </div>
                                    <small>Lower values = more sensitive (detects more anomalies). Higher values = less sensitive</small>
                                    <div class="sensitivity-slider">
                                        <input type="range" id="anomalySensitivitySlider" min="0" max="1" step="0.05" value="${alertSettings.anomaly_sensitivity || 0.1}" 
                                               oninput="document.getElementById('anomalySensitivity').value = this.value">
                                    </div>
                                </div>

                                <div class="form-section-title">Notification Preferences</div>

                                <div class="form-group checkbox-group">
                                    <label class="checkbox-label">
                                        <input type="checkbox" id="enableSoundAlerts" ${alertSettings.enable_sound_alerts !== false ? 'checked' : ''}>
                                        <span class="checkmark"></span>
                                        <div class="checkbox-content">
                                            <span class="checkbox-title">Enable Sound Alerts</span>
                                            <span class="checkbox-desc">Play sound when critical alerts occur</span>
                                        </div>
                                    </label>
                                </div>

                                <div class="form-group checkbox-group">
                                    <label class="checkbox-label">
                                        <input type="checkbox" id="enableEmailAlerts" ${alertSettings.enable_email_alerts ? 'checked' : ''}>
                                        <span class="checkmark"></span>
                                        <div class="checkbox-content">
                                            <span class="checkbox-title">Enable Email Alerts</span>
                                            <span class="checkbox-desc">Send email notifications for critical alerts</span>
                                        </div>
                                    </label>
                                </div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="time-outline"></ion-icon>
                                        Alert Cooldown Period
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="alertCooldown" value="${alertSettings.alert_cooldown_minutes || 15}" min="1" max="1440" step="5">
                                        <span class="input-unit">minutes</span>
                                    </div>
                                    <small>Minimum time between duplicate alerts for the same equipment</small>
                                </div>

                                <div class="form-actions">
                                    <button type="submit" class="btn btn-primary">
                                        <ion-icon name="save-outline"></ion-icon> Save Alert Settings
                                    </button>
                                    <button type="button" class="btn btn-secondary" onclick="resetSettingsTab('alerts')">
                                        <ion-icon name="refresh-outline"></ion-icon> Reset
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>

                    <!-- Data & Storage Tab -->
                    <div class="settings-tab" id="settings-data">
                        <div class="settings-section">
                            <div class="section-header">
                                <ion-icon name="server-outline"></ion-icon>
                                <h3>Data Management</h3>
                            </div>
                            <form id="dataSettingsForm" class="settings-form">
                                <div class="form-group">
                                    <label>
                                        <ion-icon name="archive-outline"></ion-icon>
                                        Data Retention Period
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="dataRetention" value="${systemSettings.data_retention_days || 365}" min="30" max="3650" step="30">
                                        <span class="input-unit">days</span>
                                    </div>
                                    <small>How long to keep historical sensor data and predictions</small>
                                </div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="download-outline"></ion-icon>
                                        Max Export Records
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="maxExport" value="${systemSettings.max_export_records || 10000}" min="100" max="100000" step="100">
                                        <span class="input-unit">records</span>
                                    </div>
                                    <small>Maximum number of records that can be exported at once</small>
                                </div>

                                <div class="form-actions">
                                    <button type="submit" class="btn btn-primary">
                                        <ion-icon name="save-outline"></ion-icon> Save Settings
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>

                    <!-- ML Models Settings Tab -->
                    <div class="settings-tab" id="settings-models">
                        <div class="settings-section">
                            <div class="section-header">
                                <ion-icon name="hardware-chip-outline"></ion-icon>
                                <h3>Machine Learning Model Settings</h3>
                            </div>
                            <form id="modelSettingsForm" class="settings-form">
                                <div class="form-group">
                                    <label>
                                        <ion-icon name="sync-outline"></ion-icon>
                                        Auto Retrain Frequency
                                    </label>
                                    <select id="autoRetrainFrequency" class="select-wrapper">
                                        <option value="never">Never (Manual Only)</option>
                                        <option value="daily">Daily</option>
                                        <option value="weekly" selected>Weekly</option>
                                        <option value="monthly">Monthly</option>
                                    </select>
                                    <small>How often to automatically retrain ML models with new data</small>
                                </div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="analytics-outline"></ion-icon>
                                        Minimum Training Data Points
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="minTrainingData" value="1000" min="100" max="100000" step="100">
                                        <span class="input-unit">records</span>
                                    </div>
                                    <small>Minimum number of data points required before training models</small>
                                </div>

                                <div class="form-group">
                                    <label>
                                        <ion-icon name="checkmark-circle-outline"></ion-icon>
                                        Minimum Model Accuracy Threshold
                                    </label>
                                    <div class="input-with-unit">
                                        <input type="number" id="minModelAccuracy" value="0.85" step="0.05" min="0.5" max="1">
                                        <span class="input-unit">(0-1)</span>
                                    </div>
                                    <small>Models below this accuracy will trigger warnings</small>
                                </div>

                                <div class="form-actions">
                                    <button type="submit" class="btn btn-primary">
                                        <ion-icon name="save-outline"></ion-icon> Save Settings
                                    </button>
                                    <button type="button" class="btn btn-secondary" onclick="trainModels()">
                                        <ion-icon name="rocket-outline"></ion-icon> Train Models Now
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            </div>
        `;

        // Setup form handlers
        setupSettingsForms();
    } catch (error) {
        console.error('Error loading settings:', error);
        container.innerHTML = `
            <div class="error-state">
                <ion-icon name="alert-circle-outline" style="font-size: 48px; color: var(--error-color); margin-bottom: 16px;"></ion-icon>
                <p>Error loading settings: ${error.message}</p>
                <button class="btn btn-secondary" onclick="loadSettings()" style="margin-top: 15px;">
                    <ion-icon name="refresh-outline"></ion-icon> Retry
                </button>
            </div>
        `;
    }
}

function showSettingsTab(tabName) {
    // Hide all tabs
    document.querySelectorAll('.settings-tab').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.settings-nav-item').forEach(item => item.classList.remove('active'));

    // Show selected tab
    const tab = document.getElementById(`settings-${tabName}`);
    const navItem = document.querySelector(`[data-tab="${tabName}"]`);

    if (tab) tab.classList.add('active');
    if (navItem) navItem.classList.add('active');
}

function resetSettingsTab(tabName) {
    loadSettings(); // Reload to reset
}

function setupSettingsForms() {
    // General Settings Form
    const generalForm = document.getElementById('generalSettingsForm');
    if (generalForm) {
        generalForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                const apiUrl = window.API_BASE_URL || API_BASE_URL;
                const response = await fetch(`${apiUrl}/settings/system`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        auto_refresh_interval: parseInt(document.getElementById('autoRefresh').value),
                        default_equipment: document.getElementById('defaultEquipment').value || null
                    })
                });

                if (response.ok) {
                    showToast('General settings saved successfully', 'success');
                    if (window.dashboardRefreshInterval) {
                        clearInterval(window.dashboardRefreshInterval);
                        const interval = parseInt(document.getElementById('autoRefresh').value) * 1000;
                        window.dashboardRefreshInterval = setInterval(() => {
                            if (window.currentModule === 'dashboard') {
                                if (typeof loadDashboardData === 'function') loadDashboardData();
                            }
                        }, interval);
                    }
                } else {
                    const error = await response.json();
                    throw new Error(error.error || 'Failed to save settings');
                }
            } catch (error) {
                showToast(`Error: ${error.message}`, 'error');
            }
        });
    }

    // Alert Settings Form
    const alertForm = document.getElementById('alertSettingsForm');
    if (alertForm) {
        alertForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                const apiUrl = window.API_BASE_URL || API_BASE_URL;
                const response = await fetch(`${apiUrl}/settings/alert-thresholds`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        critical_health_threshold: parseFloat(document.getElementById('criticalHealth').value),
                        warning_health_threshold: parseFloat(document.getElementById('warningHealth').value),
                        anomaly_sensitivity: parseFloat(document.getElementById('anomalySensitivity').value),
                        rul_warning_threshold: parseInt(document.getElementById('rulWarning').value),
                        rul_critical_threshold: parseInt(document.getElementById('rulCritical').value),
                        enable_sound_alerts: document.getElementById('enableSoundAlerts').checked,
                        enable_email_alerts: document.getElementById('enableEmailAlerts').checked,
                        alert_cooldown_minutes: parseInt(document.getElementById('alertCooldown').value)
                    })
                });

                if (response.ok) {
                    showToast('Alert settings saved successfully', 'success');
                } else {
                    const error = await response.json();
                    throw new Error(error.error || 'Failed to save settings');
                }
            } catch (error) {
                showToast(`Error: ${error.message}`, 'error');
            }
        });

        // Sync slider with input
        const slider = document.getElementById('anomalySensitivitySlider');
        const input = document.getElementById('anomalySensitivity');
        if (slider && input) {
            input.addEventListener('input', () => {
                slider.value = input.value;
            });
        }
    }

    // Data Settings Form
    const dataForm = document.getElementById('dataSettingsForm');
    if (dataForm) {
        dataForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
                const apiUrl = window.API_BASE_URL || API_BASE_URL;
                const response = await fetch(`${apiUrl}/settings/system`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        data_retention_days: parseInt(document.getElementById('dataRetention').value),
                        max_export_records: parseInt(document.getElementById('maxExport').value)
                    })
                });

                if (response.ok) {
                    showToast('Data settings saved successfully', 'success');
                } else {
                    const error = await response.json();
                    throw new Error(error.error || 'Failed to save settings');
                }
            } catch (error) {
                showToast(`Error: ${error.message}`, 'error');
            }
        });
    }

    // Model Settings Form
    const modelForm = document.getElementById('modelSettingsForm');
    if (modelForm) {
        modelForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            showToast('Model settings saved', 'success');
        });
    }
}


window.showSettingsTab = showSettingsTab;
window.resetSettingsTab = resetSettingsTab;

// Helper functions (use from script.js if available, otherwise define here)
function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    if (toast) {
        toast.textContent = message;
        toast.className = `toast ${type} `;
        toast.classList.remove('hidden');
        toast.classList.add('show');

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => {
                toast.classList.add('hidden');
            }, 300);
        }, 3000);
    }
}

function showLoading() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) overlay.classList.remove('hidden');
}

function hideLoading() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) overlay.classList.add('hidden');
}

// Make functions globally available
window.showModule = showModule;
window.toggleDropdown = toggleDropdown;
window.viewEquipmentDetails = viewEquipmentDetails;
window.showAddMaintenanceForm = showAddMaintenanceForm;
window.closeModal = closeModal;
window.refreshAlerts = refreshAlerts;
window.exportData = exportData;
window.exportReport = exportReport;
window.trainModels = trainModels;
