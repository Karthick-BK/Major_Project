// Real-Time Monitor Module
// Uses global API_BASE_URL from script.js

let realtimeUpdateInterval = null;
let updateFrequency = 2000; // 2 seconds default
let currentViewMode = 'cards';
let realtimeData = {};
let chartInstances = {
    realtimeTempChart: null,
    realtimeVibChart: null,
    realtimeHealthChart: null,
    realtimeRulChart: null
};

// Initialize real-time monitor
function initRealtimeMonitor() {
    loadRealtimeData();
    setupRealtimeListeners();
}

function setupRealtimeListeners() {
    // Search input
    const searchInput = document.getElementById('monitorSearch');
    if (searchInput) {
        searchInput.addEventListener('input', handleMonitorSearch);
    }

    // Update frequency selector in HUD
    const updateFreq = document.getElementById('updateFrequency');
    if (updateFreq) {
        updateFreq.addEventListener('change', changeUpdateFrequency);
    }
}

function toggleRealtimeMonitor() {
    const content = document.getElementById('realtimeMonitorContent');
    const toggleBtn = document.getElementById('toggleMonitorBtn');
    const toggleIcon = document.getElementById('toggleIcon');
    const toggleText = document.getElementById('toggleText');

    if (content.classList.contains('expanded')) {
        content.classList.remove('expanded');
        content.classList.add('collapsed');
        if (toggleIcon) toggleIcon.setAttribute('name', 'chevron-forward-outline');
        if (toggleText) toggleText.textContent = 'Expand';
        stopRealtimeUpdates();
    } else {
        content.classList.remove('collapsed');
        content.classList.add('expanded');
        if (toggleIcon) toggleIcon.setAttribute('name', 'chevron-down-outline');
        if (toggleText) toggleText.textContent = 'Collapse';
        loadRealtimeData();
    }
}

function setViewMode(mode) {
    currentViewMode = mode;

    // Update tab indicators
    document.querySelectorAll('.view-tab').forEach(tab => {
        tab.classList.remove('active');
        if (tab.getAttribute('onclick')?.includes(`'${mode}'`)) {
            tab.classList.add('active');
        }
    });

    // Hide all views
    document.querySelectorAll('.view-mode').forEach(view => {
        view.classList.remove('active');
    });

    // Show selected view
    const selectedView = document.getElementById(`view-${mode}`);
    if (selectedView) {
        selectedView.classList.add('active');
        loadRealtimeData();
    }
}

function handleMonitorSearch() {
    const query = document.getElementById('monitorSearch')?.value.toLowerCase() || '';
    updateViewDisplay(query);
}

async function loadRealtimeData() {
    try {
        // Get all equipment data
        const sensorsResponse = await fetch(`${API_BASE_URL}/sensors/recent?hours=1&limit=100`);
        const sensorsData = await sensorsResponse.json();

        // Get latest predictions
        const predictionsResponse = await fetch(`${API_BASE_URL}/predictions?limit=50`);
        const predictionsData = await predictionsResponse.json();

        // Combine data by equipment
        const equipmentMap = new Map();

        if (sensorsData.data) {
            sensorsData.data.forEach(reading => {
                const eqId = reading.equipment_id;
                if (!equipmentMap.has(eqId)) {
                    equipmentMap.set(eqId, {
                        id: eqId,
                        readings: [],
                        latest: null
                    });
                }
                const eq = equipmentMap.get(eqId);
                eq.readings.push(reading);
                if (!eq.latest || new Date(reading.timestamp) > new Date(eq.latest.timestamp)) {
                    eq.latest = reading;
                }
            });
        }

        // Add predictions
        if (predictionsData.data) {
            predictionsData.data.forEach(pred => {
                const eqId = pred.equipment_id;
                if (equipmentMap.has(eqId)) {
                    equipmentMap.get(eqId).prediction = pred;
                }
            });
        }

        realtimeData = Object.fromEntries(equipmentMap);

        // Update display based on current view mode
        updateViewDisplay();

        // Update status bar
        updateStatusBar();

    } catch (error) {
        console.error('Error loading real-time data:', error);
        loadDemoRealtimeData();
    }
}

function updateViewDisplay(filter = '') {
    const searchQuery = filter || document.getElementById('monitorSearch')?.value.toLowerCase() || '';

    switch (currentViewMode) {
        case 'cards':
            updateCardsView(searchQuery);
            break;
        case 'table':
            updateTableView(searchQuery);
            break;
        case 'charts':
            updateChartsView();
            break;
    }
}

function updateCardsView(filter = '') {
    const container = document.getElementById('realtimeCardsGrid');
    if (!container) return;

    let equipmentList = Object.values(realtimeData);

    // Apply filter
    if (filter) {
        equipmentList = equipmentList.filter(eq =>
            eq.id.toLowerCase().includes(filter)
        );
    }

    if (equipmentList.length === 0) {
        container.innerHTML = `<div class="empty-state">${filter ? 'No equipment matches your search.' : 'No equipment data available'}</div>`;
        return;
    }

    container.innerHTML = equipmentList.map(eq => {
        const latest = eq.latest;
        const pred = eq.prediction || {};
        const healthScore = pred.health_score || 0.5;
        const status = pred.health_status || 'warning';
        const rul = pred.rul || 500;
        const isLive = realtimeUpdateInterval !== null;

        return `
            <div class="realtime-card ${status}">
                ${isLive ? '<div class="live-indicator pulsing"></div>' : ''}
                <div class="realtime-card-header">
                    <h3>${eq.id}</h3>
                    <span class="status-badge ${status}">${status}</span>
                </div>
                <div class="realtime-metrics">
                    <div class="realtime-metric">
                        <span class="metric-label">Temperature</span>
                        <span class="metric-value">${latest?.temperature?.toFixed(1) || '--'}<span class="metric-unit">°C</span></span>
                    </div>
                    <div class="realtime-metric">
                        <span class="metric-label">Vibration</span>
                        <span class="metric-value">${latest?.vibration?.toFixed(3) || '--'}</span>
                    </div>
                    <div class="realtime-metric">
                        <span class="metric-label">Pressure</span>
                        <span class="metric-value">${latest?.pressure?.toFixed(1) || '--'}<span class="metric-unit">psi</span></span>
                    </div>
                    <div class="realtime-metric">
                        <span class="metric-label">Health</span>
                        <span class="metric-value">${(healthScore * 100).toFixed(1)}<span class="metric-unit">%</span></span>
                    </div>
                    <div class="realtime-health-section">
                        <div class="progress-bar">
                            <div class="progress-fill" style="width: ${healthScore * 100}%"></div>
                        </div>
                    </div>
                    <div class="realtime-metric" style="grid-column: span 2;">
                        <span class="metric-label">Remaining Useful Life (RUL)</span>
                        <span class="metric-value">${Math.round(rul)}<span class="metric-unit">estimated hours</span></span>
                    </div>
                </div>
                <div class="model-footer" style="margin-top: 20px; padding-top: 15px;">
                    <div class="footer-item">
                        <ion-icon name="time-outline"></ion-icon>
                        Updated: ${latest?.timestamp ? new Date(latest.timestamp).toLocaleTimeString() : '--'}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function updateTableView(filter = '') {
    const tbody = document.getElementById('realtimeTableBody');
    if (!tbody) return;

    let equipmentList = Object.values(realtimeData);

    // Apply filter
    if (filter) {
        equipmentList = equipmentList.filter(eq =>
            eq.id.toLowerCase().includes(filter)
        );
    }

    if (equipmentList.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="loading">${filter ? 'No equipment matches your search.' : 'No data available'}</td></tr>`;
        return;
    }

    tbody.innerHTML = equipmentList.map(eq => {
        const latest = eq.latest;
        const pred = eq.prediction || {};
        const healthScore = pred.health_score || 0.5;
        const status = pred.health_status || 'warning';
        const rul = pred.rul || 500;

        return `
            <tr>
                <td><strong>${eq.id}</strong></td>
                <td>${latest?.temperature?.toFixed(2) || '--'}°C</td>
                <td>${latest?.vibration?.toFixed(3) || '--'}</td>
                <td>${latest?.pressure?.toFixed(2) || '--'} psi</td>
                <td>${(healthScore * 100).toFixed(1)}%</td>
                <td>${Math.round(rul)} hrs</td>
                <td><span class="status-badge ${status}">${status}</span></td>
                <td>${latest?.timestamp ? new Date(latest.timestamp).toLocaleTimeString() : '--'}</td>
            </tr>
        `;
    }).join('');
}

function updateChartsView() {
    const equipmentList = Object.values(realtimeData);
    if (equipmentList.length === 0) return;

    const tempData = [];
    const vibData = [];
    const healthData = [];
    const rulData = [];
    const labels = [];

    equipmentList.forEach(eq => {
        labels.push(eq.id);
        tempData.push(eq.latest?.temperature || 0);
        vibData.push(eq.latest?.vibration || 0);
        healthData.push((eq.prediction?.health_score || 0.5) * 100);
        rulData.push(eq.prediction?.rul || 500);
    });

    updateChart('realtimeTempChart', 'Temperature (°C)', tempData, labels, '#ef4444');
    updateChart('realtimeVibChart', 'Vibration', vibData, labels, '#f59e0b');
    updateChart('realtimeHealthChart', 'Health Score (%)', healthData, labels, '#10b981');
    updateChart('realtimeRulChart', 'RUL (hours)', rulData, labels, '#2563eb');
}

function updateChart(canvasId, label, data, labels, color) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (chartInstances[canvasId]) {
        const chart = chartInstances[canvasId];
        chart.data.labels = labels;
        chart.data.datasets[0].data = data;
        chart.data.datasets[0].label = label;
        chart.update('none');
        return;
    }

    chartInstances[canvasId] = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: label,
                data: data,
                backgroundColor: color + '33',
                borderColor: color,
                borderWidth: 2,
                borderRadius: 8,
                borderSkipped: false
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 400, easing: 'easeOutQuart' },
            scales: {
                y: { beginAtZero: true, grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#94a3b8' } },
                x: { grid: { display: false }, ticks: { color: '#94a3b8' } }
            },
            plugins: {
                legend: { display: false },
                tooltip: { backgroundColor: 'rgba(17, 24, 39, 0.9)', titleFont: { size: 14, weight: 'bold' }, padding: 12, displayColors: false }
            }
        }
    });
}

function updateStatusBar() {
    const lastUpdate = document.getElementById('lastUpdateTime');
    const connectedCount = document.getElementById('connectedEquipmentCount');
    if (lastUpdate) lastUpdate.textContent = new Date().toLocaleTimeString();
    if (connectedCount) connectedCount.textContent = Object.keys(realtimeData).length;
}

function startRealtimeUpdates() {
    if (realtimeUpdateInterval) return;
    const startBtn = document.getElementById('startRealtimeBtn');
    const stopBtn = document.getElementById('stopRealtimeBtn');
    const statusContainer = document.getElementById('realtimeStatus');
    if (startBtn) startBtn.style.display = 'none';
    if (stopBtn) stopBtn.style.display = 'flex';
    if (statusContainer) {
        statusContainer.innerHTML = '<span class="status-dot active"></span><span class="status-text" style="color:var(--success-color)">LIVE</span>';
    }
    loadRealtimeData();
    realtimeUpdateInterval = setInterval(() => { loadRealtimeData(); }, updateFrequency);
    showToast('Real-time monitoring started', 'success');
}

function stopRealtimeUpdates() {
    if (realtimeUpdateInterval) { clearInterval(realtimeUpdateInterval); realtimeUpdateInterval = null; }
    const startBtn = document.getElementById('startRealtimeBtn');
    const stopBtn = document.getElementById('stopRealtimeBtn');
    const statusContainer = document.getElementById('realtimeStatus');
    if (startBtn) startBtn.style.display = 'flex';
    if (stopBtn) stopBtn.style.display = 'none';
    if (statusContainer) {
        statusContainer.innerHTML = '<span class="status-dot"></span><span class="status-text">OFFLINE</span>';
    }
    updateViewDisplay();
    showToast('Real-time monitoring stopped', 'success');
}

function changeUpdateFrequency() {
    const select = document.getElementById('updateFrequency');
    if (!select) return;

    updateFrequency = parseInt(select.value);

    // Restart updates if running
    if (realtimeUpdateInterval) {
        stopRealtimeUpdates();
        startRealtimeUpdates();
    }
}

function loadDemoRealtimeData() {
    const demoEquipment = ['EQ-1', 'EQ-2', 'EQ-3', 'EQ-4', 'EQ-5'];
    realtimeData = {};
    demoEquipment.forEach((eqId, index) => {
        realtimeData[eqId] = {
            id: eqId,
            latest: { temperature: 50 + Math.random() * 10, vibration: 0.3 + Math.random() * 0.2, pressure: 30 + Math.random() * 5, timestamp: new Date().toISOString() },
            prediction: { health_score: 0.5 + Math.random() * 0.4, health_status: index % 3 === 0 ? 'good' : index % 3 === 1 ? 'warning' : 'critical', rul: 200 + Math.random() * 800 }
        };
    });
    updateViewDisplay();
    updateStatusBar();
}

// Make functions globally available
window.toggleRealtimeMonitor = toggleRealtimeMonitor;
window.setViewMode = setViewMode;
window.startRealtimeUpdates = startRealtimeUpdates;
window.stopRealtimeUpdates = stopRealtimeUpdates;
window.changeUpdateFrequency = changeUpdateFrequency;
window.handleMonitorSearch = handleMonitorSearch;

// Initialize when module is loaded
if (document.getElementById('module-realtime-monitor')) {
    // Wait for DOM to be ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initRealtimeMonitor);
    } else {
        initRealtimeMonitor();
    }
}
