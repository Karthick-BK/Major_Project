// ==================== Predictive Maintenance Dashboard ====================
const API_BASE_URL = window.location.protocol === 'file:'
    ? 'http://localhost:5000/api'
    : '/api';
window.API_BASE_URL = API_BASE_URL;
let backendConnected = false;

// Chart instances
let trendsChart = null;
let healthChart = null;

// Track current equipment being displayed in charts
let currentChartEquipmentId = null;

// Track current module for module-specific refreshes
let currentModule = 'dashboard';

// Throttling for chart updates to prevent janky behavior
let lastTrendsUpdate = 0;
let lastHealthUpdate = 0;
const CHART_UPDATE_THROTTLE = 3000; // Minimum 3 seconds between chart updates

// ==================== Initialization ====================

document.addEventListener('DOMContentLoaded', () => {
    checkBackendConnection();
    setupEventListeners();
    // DON'T load data on startup — wait for user to click Refresh
});

async function checkBackendConnection(retryCount = 0) {
    const maxRetries = 3;
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000); // Increased timeout to 5s

        const response = await fetch(`${API_BASE_URL}/health`, {
            method: 'GET',
            signal: controller.signal,
            headers: { 
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            mode: 'cors', // Explicitly enable CORS
            cache: 'no-cache', // Prevent caching
            credentials: 'omit' // Don't send credentials
        });

        clearTimeout(timeoutId);

        if (response.ok) {
            const data = await response.json();
            backendConnected = true;
            window.backendConnected = true; // Make it globally accessible
            updateConnectionStatus(true, data);
            console.log('Backend connected successfully', data);

            // Auto-populate equipment dropdown from backend
            try {
                await loadEquipmentList();
            } catch (e) {
                console.warn('Could not load equipment list:', e.message);
            }

            // If models are ready, load dashboard data automatically
            if (data.models_ready) {
                try {
                    loadDashboardData();
                } catch (e) {
                    console.warn('Could not load dashboard data:', e.message);
                }
            }
            
            // Schedule periodic health check (every 30 seconds)
            if (!window.healthCheckInterval) {
                window.healthCheckInterval = setInterval(() => {
                    checkBackendConnection().catch(err => {
                        console.warn('Periodic health check failed:', err.message);
                    });
                }, 60000); // Check every 60 seconds instead of 30
            }
            
            return true;
        } else {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
    } catch (error) {
        backendConnected = false;
        window.backendConnected = false; // Make it globally accessible
        
        // Retry logic for transient errors
        if (retryCount < maxRetries && (error.name === 'AbortError' || error.message.includes('Failed to fetch'))) {
            console.log(`Connection attempt ${retryCount + 1} failed. Retrying in 2s...`);
            setTimeout(() => {
                checkBackendConnection(retryCount + 1);
            }, 2000);
            return false;
        }
        
        updateConnectionStatus(false);
        console.log('Backend not available:', error.message);

        // Show user-friendly message
        if (error.name === 'AbortError') {
            console.log('Connection timeout - backend may be slow or unavailable');
        } else if (error.message.includes('Failed to fetch')) {
            console.log('Network error - check if backend server is running on http://localhost:5000');
        }
    }
    return false;
}

async function retryConnection() {
    const statusEl = document.getElementById('connectionStatus');
    if (statusEl) statusEl.innerHTML = '<span style="color: #f59e0b;">● Reconnecting...</span>';
    
    // Clear any existing interval
    if (window.healthCheckInterval) {
        clearInterval(window.healthCheckInterval);
        window.healthCheckInterval = null;
    }
    
    await checkBackendConnection();
}
window.retryConnection = retryConnection;

function updateConnectionStatus(connected, healthData) {
    const statusEl = document.getElementById('connectionStatus');
    const generateBtn = document.getElementById('generateDataBtn');

    if (connected) {
        if (statusEl) {
            const modelsReady = healthData?.models_ready;
            const initInfo = healthData?.init;

            if (modelsReady) {
                statusEl.innerHTML = '<span style="color: #10b981;">● Connected — System Ready</span>';
                hideLoading(); // Safety hide
            } else if (initInfo) {
                const percentage = initInfo.percentage || 0;
                const message = initInfo.message || 'Initializing...';
                statusEl.innerHTML = `<span style="color: #f59e0b;">● Connected — ${message} (${percentage}%)</span>`;

                // Show/Update loading overlay if still initializing
                showLoading(message, percentage);

                // Re-check more frequently during init
                setTimeout(() => checkBackendConnection(), 3000);
            } else {
                statusEl.innerHTML = '<span style="color: #f59e0b;">● Connected — Models Training...</span>';
                setTimeout(() => checkBackendConnection(), 5000);
            }
        }
        if (generateBtn) generateBtn.style.display = 'inline-block';
    } else {
        if (statusEl) {
            statusEl.innerHTML = '● Offline — <a href="#" onclick="retryConnection(); return false;" style="color: #f59e0b; text-decoration: underline;">Retry</a>';
            statusEl.style.color = '#ef4444';
        }
        if (generateBtn) generateBtn.style.display = 'none';
    }
}

// ==================== Equipment List ====================

async function loadEquipmentList() {
    try {
        const response = await fetch(`${API_BASE_URL}/equipment/list`);
        if (response.ok) {
            const data = await response.json();
            const select = document.getElementById('equipmentSelect');
            if (select && data.equipment && data.equipment.length > 0) {
                select.innerHTML = data.equipment.map(eq =>
                    `<option value="${eq.id}">${eq.id} — ${eq.type}</option>`
                ).join('');
            }
        }
    } catch (e) {
        console.log('Could not load equipment list:', e.message);
    }
}

// ==================== Event Listeners ====================

function setupEventListeners() {
    // Navigation item click handlers
    document.querySelectorAll('.nav-item[data-module], .nav-subitem[data-module]').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const moduleName = item.getAttribute('data-module');
            if (moduleName && typeof showModule === 'function') {
                showModule(moduleName);
            }
        });
    });

    const refreshBtn = document.getElementById('refreshBtn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
            if (window.currentModule === 'dashboard' || !window.currentModule) {
                loadDashboardData();
            } else if (typeof loadModuleData === 'function') {
                loadModuleData(window.currentModule);
            }
            showToast('Refreshing data...', 'info');
        });
    }

    const equipSelect = document.getElementById('equipmentSelect');
    if (equipSelect) {
        equipSelect.addEventListener('change', () => {
            if (window.currentModule === 'dashboard' || !window.currentModule) {
                loadDashboardData();
            } else if (typeof loadModuleData === 'function') {
                loadModuleData(window.currentModule);
            }
            // Keep Alerts badge aligned with the currently selected/working machine
            try {
                if (typeof window.updateAlertBadge === 'function') {
                    window.updateAlertBadge(equipSelect.value);
                }
            } catch (_) {}
        });
    }

    const trainBtn = document.getElementById('trainModelsBtn');
    if (trainBtn) trainBtn.addEventListener('click', trainModels);

    const loadMoreBtn = document.getElementById('loadMoreBtn');
    if (loadMoreBtn) loadMoreBtn.addEventListener('click', loadMoreSensorData);

    const generateBtn = document.getElementById('generateDataBtn');
    if (generateBtn) generateBtn.addEventListener('click', generateSampleData);
}

// ==================== Dashboard Data Loading ====================

async function loadDashboardData() {
    if (!backendConnected) {
        showToast('Backend not connected. Please start the server and retry.', 'error');
        return;
    }

    try {
        showLoading();

        // Get equipment ID - handle case where element doesn't exist or is empty
        const equipmentSelect = document.getElementById('equipmentSelect');
        let equipmentId = equipmentSelect ? equipmentSelect.value : null;

        // If no equipment selected, try to get first available equipment
        if (!equipmentId) {
            try {
                const equipResponse = await fetch(`${API_BASE_URL}/equipment/list`);
                if (equipResponse.ok) {
                    const equipData = await equipResponse.json();
                    if (equipData.equipment && equipData.equipment.length > 0) {
                        equipmentId = equipData.equipment[0].id;
                        // Update the select if it exists
                        if (equipmentSelect) {
                            equipmentSelect.value = equipmentId;
                        }
                    }
                }
            } catch (e) {
                console.warn('Could not fetch equipment list:', e);
            }
        }

        // If still no equipment, use default
        if (!equipmentId) {
            equipmentId = 'MOTOR-001'; // Default fallback
        }

        // Load predictions with better error handling
        let predictions = null;
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000); // Increased timeout

            const predictionsResponse = await fetch(`${API_BASE_URL}/predict`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ equipment_id: equipmentId }),
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (predictionsResponse.ok) {
                predictions = await predictionsResponse.json();
                updateStatusCards(predictions);
                // Backend now automatically stores predictions when generated
            } else {
                const err = await predictionsResponse.json().catch(() => ({ error: 'Unknown error' }));
                console.warn('Predictions failed:', err.error);
                // Don't show error toast here - just log it and continue
                // The status cards will show default values
            }
        } catch (error) {
            if (error.name === 'AbortError') {
                console.warn('Predictions request timed out');
            } else {
                console.warn('Error loading predictions:', error.message);
            }
            // Continue loading other data even if predictions fail
        }

        // Load sensor data and trends in parallel
        // Use Promise.allSettled so one failure doesn't stop others
        const results = await Promise.allSettled([
            equipmentId ? loadSensorData(equipmentId) : Promise.resolve(),
            equipmentId ? loadTrends(equipmentId) : Promise.resolve()
        ]);

        // Log any failures but don't show error toasts for each one
        results.forEach((result, index) => {
            if (result.status === 'rejected') {
                const functionNames = ['loadSensorData', 'loadTrends'];
                console.warn(`Failed to load ${functionNames[index]}:`, result.reason);
            }
        });

        hideLoading();

        // Show success message only if at least some data loaded
        const successCount = results.filter(r => r.status === 'fulfilled').length;
        if (successCount > 0) {
            console.log(`Dashboard loaded successfully (${successCount}/${results.length} components)`);
        }
    } catch (error) {
        console.error('Error loading dashboard:', error);
        showToast(`Failed to load dashboard data: ${error.message}`, 'error');
        hideLoading();
    }
}

// ==================== Status Cards ====================

function updateStatusCards(predictions) {
    const healthScore = predictions.health_scores?.[0] || 0;
    const healthStatus = predictions.health_status?.[0] || 'unknown';
    const rul = predictions.rul?.[0] || 0;
    const anomalyScore = predictions.anomaly_scores?.[0] || 0;
    const isAnomaly = predictions.is_anomaly?.[0] || false;

    // Health card
    const healthEl = document.getElementById('healthScore');
    if (healthEl) healthEl.textContent = (healthScore * 100).toFixed(1) + '%';

    const healthStatusEl = document.getElementById('healthStatus');
    if (healthStatusEl) {
        healthStatusEl.textContent = healthStatus.charAt(0).toUpperCase() + healthStatus.slice(1);
        healthStatusEl.className = `health-status ${healthStatus}`;
    }

    const healthProgress = document.getElementById('healthProgress');
    if (healthProgress) healthProgress.style.width = (healthScore * 100) + '%';

    // RUL card
    const rulEl = document.getElementById('rulValue');
    if (rulEl) rulEl.textContent = Math.round(rul);

    // Anomaly card
    const anomalyIndicator = document.getElementById('anomalyIndicator');
    if (anomalyIndicator) {
        if (isAnomaly) {
            anomalyIndicator.className = 'anomaly-indicator anomaly';
            anomalyIndicator.innerHTML = '<span class="anomaly-icon">⚠</span><span class="anomaly-text">Anomaly Detected</span>';
        } else {
            anomalyIndicator.className = 'anomaly-indicator normal';
            anomalyIndicator.innerHTML = '<span class="anomaly-icon">✓</span><span class="anomaly-text">Normal</span>';
        }
    }

    const anomalyScoreEl = document.getElementById('anomalyScore');
    if (anomalyScoreEl) anomalyScoreEl.textContent = `Score: ${anomalyScore.toFixed(2)}`;
}

// ==================== Sensor Data ====================

async function loadSensorData(equipmentId) {
    if (!equipmentId) {
        const tbody = document.getElementById('sensorTableBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-secondary);">No equipment selected.</td></tr>';
        }
        return;
    }

    try {
        const response = await fetch(`${API_BASE_URL}/sensors/recent?equipment_id=${equipmentId}&hours=24`, {
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        const tbody = document.getElementById('sensorTableBody');
        if (!tbody) return;

        if (data.data && data.data.length > 0) {
            tbody.innerHTML = data.data.slice(0, 10).map(reading => `
                <tr>
                    <td>${formatDateTime(reading.timestamp)}</td>
                    <td>${reading.temperature ? reading.temperature.toFixed(2) : 'N/A'}°C</td>
                    <td>${reading.vibration ? reading.vibration.toFixed(3) : 'N/A'}</td>
                    <td>${reading.pressure ? reading.pressure.toFixed(2) : 'N/A'}</td>
                    <td>${reading.humidity ? reading.humidity.toFixed(2) : 'N/A'}</td>
                    <td>${reading.rpm ? reading.rpm.toFixed(0) : 'N/A'}</td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-secondary);">No sensor data available. Data is being generated in the background.</td></tr>';
        }
    } catch (error) {
        console.error('Error loading sensor data:', error);
        const tbody = document.getElementById('sensorTableBody');
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color: var(--text-secondary);">Error loading sensor data: ${error.message}</td></tr>`;
        }
    }
}

// ==================== Predictions Table ====================

async function loadPredictionsTable(equipmentId) {
    if (!equipmentId) {
        const tbody = document.getElementById('predictionTableBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--text-secondary);">No equipment selected.</td></tr>';
        }
        return;
    }

    try {
        const response = await fetch(`${API_BASE_URL}/predictions?equipment_id=${equipmentId}&limit=10`, {
            headers: { 'Accept': 'application/json' }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();

        const tbody = document.getElementById('predictionTableBody');
        if (!tbody) return;

        if (data.data && data.data.length > 0) {
            tbody.innerHTML = data.data.map(pred => `
                <tr>
                    <td>${formatDateTime(pred.timestamp)}</td>
                    <td>${pred.health_score ? (pred.health_score * 100).toFixed(1) : 'N/A'}%</td>
                    <td><span class="status-badge ${pred.health_status || 'unknown'}">${pred.health_status || 'unknown'}</span></td>
                    <td>${pred.rul ? Math.round(pred.rul) : 'N/A'}</td>
                    <td><span class="status-badge ${pred.is_anomaly ? 'anomaly' : 'normal'}">${pred.is_anomaly ? 'Anomaly' : 'Normal'}</span></td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--text-secondary);">No predictions available yet. Predictions will appear after data is generated.</td></tr>';
        }
    } catch (error) {
        console.error('Error loading predictions:', error);
        const tbody = document.getElementById('predictionTableBody');
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color: var(--text-secondary);">Error loading predictions: ${error.message}</td></tr>`;
        }
    }
}

// ==================== Analytics ====================

async function loadAnalytics(equipmentId) {
    if (!equipmentId) {
        // Set default values for analytics sections
        const healthStats = document.getElementById('healthStats');
        if (healthStats) healthStats.innerHTML = '<div class="stat-item"><span class="stat-label">No data</span></div>';
        const rulStats = document.getElementById('rulStats');
        if (rulStats) rulStats.innerHTML = '<div class="stat-item"><span class="stat-label">No data</span></div>';
        const anomalyStats = document.getElementById('anomalyStats');
        if (anomalyStats) anomalyStats.innerHTML = '<div class="stat-item"><span class="stat-label">No data</span></div>';
        return;
    }

    try {
        // Health analytics
        try {
            const healthResponse = await fetch(`${API_BASE_URL}/analytics/health?equipment_id=${equipmentId}&days=30`, {
                headers: { 'Accept': 'application/json' }
            });
            if (healthResponse.ok) {
                const healthData = await healthResponse.json();
                const healthStats = document.getElementById('healthStats');
                if (healthStats) {
                    healthStats.innerHTML = `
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
                        <div class="stat-item">
                            <span class="stat-label">Total Predictions</span>
                            <span class="stat-value">${healthData.count || healthData.total_predictions || 0}</span>
                        </div>
                    `;
                }
            }
        } catch (e) {
            console.warn('Error loading health analytics:', e);
        }

        // RUL analytics
        try {
            const rulResponse = await fetch(`${API_BASE_URL}/analytics/rul?equipment_id=${equipmentId}`, {
                headers: { 'Accept': 'application/json' }
            });
            if (rulResponse.ok) {
                const rulData = await rulResponse.json();
                const rulStats = document.getElementById('rulStats');
                if (rulStats) {
                    rulStats.innerHTML = `
                        <div class="stat-item">
                            <span class="stat-label">Current RUL</span>
                            <span class="stat-value">${rulData.current_rul ? Math.round(rulData.current_rul) : 'N/A'} hrs</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Average RUL</span>
                            <span class="stat-value">${rulData.average_rul ? Math.round(rulData.average_rul) : 'N/A'} hrs</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Min RUL</span>
                            <span class="stat-value">${rulData.min_rul ? Math.round(rulData.min_rul) : 'N/A'} hrs</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Max RUL</span>
                            <span class="stat-value">${rulData.max_rul ? Math.round(rulData.max_rul) : 'N/A'} hrs</span>
                        </div>
                    `;
                }
            }
        } catch (e) {
            console.warn('Error loading RUL analytics:', e);
        }

        // Anomaly analytics
        try {
            const anomalyResponse = await fetch(`${API_BASE_URL}/analytics/anomalies?equipment_id=${equipmentId}&days=30`, {
                headers: { 'Accept': 'application/json' }
            });
            if (anomalyResponse.ok) {
                const anomalyData = await anomalyResponse.json();
                const anomalyCount = document.getElementById('anomalyCount');
                if (anomalyCount) anomalyCount.textContent = anomalyData.total_anomalies || 0;

                const anomalyStats = document.getElementById('anomalyStats');
                if (anomalyStats) {
                    anomalyStats.innerHTML = `
                        <div class="stat-item">
                            <span class="stat-label">Total Anomalies</span>
                            <span class="stat-value">${anomalyData.total_anomalies || 0}</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Anomaly Rate</span>
                            <span class="stat-value">${anomalyData.anomaly_rate ? (anomalyData.anomaly_rate * 100).toFixed(2) : '0.00'}%</span>
                        </div>
                        <div class="stat-item">
                            <span class="stat-label">Avg Score</span>
                            <span class="stat-value">${anomalyData.average_anomaly_score ? anomalyData.average_anomaly_score.toFixed(2) : '0.00'}</span>
                        </div>
                    `;
                }
            }
        } catch (e) {
            console.warn('Error loading anomaly analytics:', e);
        }
    } catch (error) {
        console.error('Error loading analytics:', error);
    }
}

// ==================== Trends & Charts ====================

async function loadTrends(equipmentId) {
    if (!equipmentId) {
        // Clear charts if no equipment
        clearCharts();
        currentChartEquipmentId = null;
        return;
    }

    // If equipment changed, clear existing charts to prevent showing stale data
    if (currentChartEquipmentId !== equipmentId) {
        console.log(`[Charts] Equipment changed from ${currentChartEquipmentId} to ${equipmentId} - clearing charts`);
        clearCharts();
        currentChartEquipmentId = equipmentId;
    }

    // Update chart headers to show selected equipment
    updateChartHeaders(equipmentId);

    console.log(`[Charts] Loading trends for equipment: ${equipmentId}`);

    try {
        // #region agent log
        fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                location: 'script.js:loadTrends',
                message: 'loadTrends start',
                data: { equipmentId },
                timestamp: Date.now(),
                runId: 'graphs_initial',
                hypothesisId: 'H1'
            })
        }).catch(() => {});
        // #endregion
        // Fetch sensor data and predictions in parallel
        const [sensorRes, predictionRes] = await Promise.all([
            fetch(`${API_BASE_URL}/sensors/recent?equipment_id=${encodeURIComponent(equipmentId)}&hours=168&limit=500`, {
                headers: { 'Accept': 'application/json' }
            }),
            fetch(`${API_BASE_URL}/predictions?equipment_id=${encodeURIComponent(equipmentId)}&limit=500`, {
                headers: { 'Accept': 'application/json' }
            })
        ]);

        if (!sensorRes.ok && !predictionRes.ok) {
            console.warn('Failed to load trend data');
            clearCharts();
            return;
        }

        let sensorData = { data: [] };
        let predictionData = { data: [] };

        if (sensorRes.ok) {
            try {
                sensorData = await sensorRes.json();
            } catch (e) {
                console.error('[Charts] Error parsing sensor data:', e);
            }
        } else {
            console.warn('[Charts] Sensor data request failed:', sensorRes.status, sensorRes.statusText);
        }

        if (predictionRes.ok) {
            try {
                predictionData = await predictionRes.json();
                console.log(`[Charts] Raw prediction response:`, predictionData);
            } catch (e) {
                console.error('[Charts] Error parsing prediction data:', e);
            }
        } else {
            const errorText = await predictionRes.text().catch(() => 'Unknown error');
            console.warn(`[Charts] Prediction data request failed: ${predictionRes.status} ${predictionRes.statusText}`, errorText);
        }

        console.log(`[Charts] Equipment: ${equipmentId}, Sensor data count: ${sensorData.data?.length || 0}, Prediction data count: ${predictionData.data?.length || 0}`);

        // Process sensor readings for trends chart - filter by equipment_id
        if (sensorData.data && sensorData.data.length > 0) {
            // Additional validation: ensure all readings belong to the selected equipment
            const filteredSensorData = sensorData.data.filter(reading => {
                const readingEquipmentId = reading.equipment_id || reading.equipmentId;
                if (readingEquipmentId !== equipmentId) {
                    console.warn(`[Charts] Filtered out sensor reading with mismatched equipment_id: ${readingEquipmentId} (expected: ${equipmentId})`);
                    return false;
                }
                return true;
            });

            if (filteredSensorData.length > 0) {
                console.log(`[Charts] Processing ${filteredSensorData.length} sensor readings for ${equipmentId}`);
                const processedSensorData = processSensorDataForChart(filteredSensorData);
                updateTrendsChart(processedSensorData, equipmentId);
            } else {
                clearTrendsChart();
                showChartNoDataMessage('trendsChart', `No sensor data available for ${equipmentId}. Data is being generated in the background.`);
            }
        } else {
            clearTrendsChart();
            showChartNoDataMessage('trendsChart', `No sensor data available for ${equipmentId}. Data is being generated in the background.`);
        }

        // Process predictions for health score chart (from ML models) - filter by equipment_id
        const predictions = predictionData.data || predictionData.predictions || [];
        if (predictions.length > 0) {
            // Additional validation: ensure all predictions belong to the selected equipment
            const filteredPredictions = predictions.filter(pred => {
                const predEquipmentId = pred.equipment_id || pred.equipmentId;
                if (predEquipmentId !== equipmentId) {
                    console.warn(`[Charts] Filtered out prediction with mismatched equipment_id: ${predEquipmentId} (expected: ${equipmentId})`);
                    return false;
                }
                return true;
            });

            if (filteredPredictions.length > 0) {
                console.log(`[Charts] Processing ${filteredPredictions.length} predictions for ${equipmentId}`);
                console.log(`[Charts] Sample prediction:`, filteredPredictions[0]);
                const processedHealthData = processHealthDataForChart(filteredPredictions);
                console.log(`[Charts] Processed health data - Timestamps: ${processedHealthData.timestamps.length}, Scores: ${processedHealthData.healthScores.length}`);
                
                if (processedHealthData.timestamps.length > 0 && processedHealthData.healthScores.length > 0) {
                    updateHealthChart(processedHealthData.timestamps, processedHealthData.healthScores, equipmentId);
                } else {
                    console.warn('[Charts] Processed health data is empty after processing');
                    clearHealthChart();
                    showChartNoDataMessage('healthChart', `No valid ML predictions found for ${equipmentId}. Generating predictions...`);
                    await generatePredictionsIfNeeded(equipmentId);
                }
            } else {
                console.warn(`[Charts] No valid predictions found for ${equipmentId} after filtering`);
                clearHealthChart();
                showChartNoDataMessage('healthChart', `No ML predictions available for ${equipmentId}. Generating predictions...`);
                await generatePredictionsIfNeeded(equipmentId);
            }
        } else {
            console.warn(`[Charts] No prediction data available for ${equipmentId}`);
            clearHealthChart();
            showChartNoDataMessage('healthChart', `No ML predictions available for ${equipmentId}. Generating initial predictions...`);
            await generatePredictionsIfNeeded(equipmentId);
        }
    } catch (error) {
        console.error('Error loading trends:', error);
        // #region agent log
        fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                location: 'script.js:loadTrends',
                message: 'loadTrends error',
                data: { equipmentId, error: String(error) },
                timestamp: Date.now(),
                runId: 'graphs_initial',
                hypothesisId: 'H1_err'
            })
        }).catch(() => {});
        // #endregion
        clearCharts();
    }
}

// Generate predictions if none exist for the equipment
async function generatePredictionsIfNeeded(equipmentId) {
    if (!equipmentId) return false;
    
    // Prevent multiple simultaneous generation requests
    if (window.generatingPredictions) {
        console.log('[Charts] Prediction generation already in progress');
        return false;
    }
    
    // Don't generate if chart already exists with data
    if (healthChart && healthChart.data && healthChart.data.datasets && healthChart.data.datasets[0] && healthChart.data.datasets[0].data && healthChart.data.datasets[0].data.length > 0) {
        console.log('[Charts] Chart already has data, skipping prediction generation');
        return false;
    }
    
    window.generatingPredictions = true;
    
    try {
        console.log(`[Charts] Attempting to generate predictions for ${equipmentId}`);
        const response = await fetch(`${API_BASE_URL}/predict`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ equipment_id: equipmentId })
        });
        
        if (response.ok) {
            const result = await response.json();
            console.log(`[Charts] Generated prediction for ${equipmentId}:`, result);
            // Wait a moment then reload trends, but don't clear the chart
            setTimeout(() => {
                window.generatingPredictions = false;
                loadTrends(equipmentId);
            }, 2000);
            return true;
        } else {
            console.warn(`[Charts] Failed to generate predictions: ${response.status}`);
            window.generatingPredictions = false;
            return false;
        }
    } catch (error) {
        console.warn(`[Charts] Error generating predictions:`, error);
        window.generatingPredictions = false;
        return false;
    }
}

function processSensorDataForChart(sensorReadings) {
    // Sort by timestamp
    const sorted = sensorReadings.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    // Group by hour to reduce data points (for better performance)
    const hourlyData = {};
    sorted.forEach(reading => {
        const date = new Date(reading.timestamp);
        const hourKey = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}-${date.getHours()}`;

        if (!hourlyData[hourKey]) {
            hourlyData[hourKey] = {
                timestamp: reading.timestamp,
                temperature: [],
                vibration: [],
                pressure: [],
                humidity: [],
                rpm: []
            };
        }

        if (reading.temperature !== null && reading.temperature !== undefined) {
            hourlyData[hourKey].temperature.push(reading.temperature);
        }
        if (reading.vibration !== null && reading.vibration !== undefined) {
            hourlyData[hourKey].vibration.push(reading.vibration);
        }
        if (reading.pressure !== null && reading.pressure !== undefined) {
            hourlyData[hourKey].pressure.push(reading.pressure);
        }
        if (reading.humidity !== null && reading.humidity !== undefined) {
            hourlyData[hourKey].humidity.push(reading.humidity);
        }
        if (reading.rpm !== null && reading.rpm !== undefined) {
            hourlyData[hourKey].rpm.push(reading.rpm);
        }
    });

    // Calculate averages for each hour
    const timestamps = [];
    const temperatures = [];
    const vibrations = [];
    const pressures = [];
    const humidities = [];
    const rpms = [];

    Object.values(hourlyData).forEach(hour => {
        timestamps.push(hour.timestamp);
        temperatures.push(hour.temperature.length > 0 ? hour.temperature.reduce((a, b) => a + b, 0) / hour.temperature.length : null);
        vibrations.push(hour.vibration.length > 0 ? hour.vibration.reduce((a, b) => a + b, 0) / hour.vibration.length : null);
        pressures.push(hour.pressure.length > 0 ? hour.pressure.reduce((a, b) => a + b, 0) / hour.pressure.length : null);
        humidities.push(hour.humidity.length > 0 ? hour.humidity.reduce((a, b) => a + b, 0) / hour.humidity.length : null);
        rpms.push(hour.rpm.length > 0 ? hour.rpm.reduce((a, b) => a + b, 0) / hour.rpm.length : null);
    });

    return {
        timestamps,
        temperature: temperatures,
        vibration: vibrations,
        pressure: pressures,
        humidity: humidities,
        rpm: rpms
    };
}

function processHealthDataForChart(predictions) {
    if (!predictions || !Array.isArray(predictions) || predictions.length === 0) {
        console.warn('[Charts] processHealthDataForChart: Invalid or empty predictions array');
        return { timestamps: [], healthScores: [] };
    }

    console.log(`[Charts] Processing ${predictions.length} predictions. Sample:`, predictions[0]);

    // Sort by timestamp (ascending for chronological order)
    const sorted = predictions.sort((a, b) => {
        const timeA = new Date(a.timestamp || a.created_at || a.date || 0).getTime();
        const timeB = new Date(b.timestamp || b.created_at || b.date || 0).getTime();
        return timeA - timeB;
    });

    const timestamps = [];
    const healthScores = [];

    sorted.forEach((pred, index) => {
        // Try multiple possible field names for timestamp
        const timestamp = pred.timestamp || pred.created_at || pred.date;
        // Try multiple possible field names for health_score
        const healthScore = pred.health_score !== undefined ? pred.health_score : 
                           (pred.healthScore !== undefined ? pred.healthScore : 
                           (pred.health !== undefined ? pred.health : null));

        // Validate timestamp
        if (!timestamp) {
            console.warn(`[Charts] Prediction ${index} missing timestamp:`, pred);
            return;
        }

        // Validate health score
        if (healthScore === null || healthScore === undefined || isNaN(healthScore)) {
            console.warn(`[Charts] Prediction ${index} has invalid health_score:`, healthScore, pred);
            return;
        }

        const scoreValue = parseFloat(healthScore);
        if (scoreValue < 0 || scoreValue > 1) {
            console.warn(`[Charts] Prediction ${index} has health_score out of range [0,1]:`, scoreValue);
            // Still include it, but log the warning
        }

        timestamps.push(timestamp);
        healthScores.push(scoreValue);
    });

    console.log(`[Charts] Processed ${timestamps.length} valid predictions out of ${predictions.length} total`);
    if (timestamps.length > 0) {
        console.log(`[Charts] First prediction: timestamp=${timestamps[0]}, score=${healthScores[0]}`);
        console.log(`[Charts] Last prediction: timestamp=${timestamps[timestamps.length - 1]}, score=${healthScores[healthScores.length - 1]}`);
    }
    return { timestamps, healthScores };
}

function clearCharts() {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            location: 'script.js:clearCharts',
            message: 'clearCharts called',
            data: {},
            timestamp: Date.now(),
            runId: 'graphs_initial',
            hypothesisId: 'H2'
        })
    }).catch(() => {});
    // #endregion
    clearTrendsChart();
    clearHealthChart();
    currentChartEquipmentId = null;
}

function clearTrendsChart() {
    const canvas = document.getElementById('trendsChart');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (trendsChart) {
            trendsChart.destroy();
            trendsChart = null;
        }
    }
}

function clearHealthChart() {
    // Only clear if we're explicitly clearing, not during updates
    if (healthChart) {
        try {
            healthChart.destroy();
        } catch (e) {
            console.warn('[Charts] Error destroying health chart:', e);
        }
        healthChart = null;
    }
    const canvas = document.getElementById('healthChart');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
}

function showChartNoDataMessage(chartId, message) {
    const canvas = document.getElementById(chartId);
    if (!canvas) return;
    
    const container = canvas.parentElement;
    if (!container) return;
    
    // Remove existing no-data message if any
    const existingMsg = container.querySelector('.chart-no-data');
    if (existingMsg) existingMsg.remove();
    
    // Create and show message
    const msgDiv = document.createElement('div');
    msgDiv.className = 'chart-no-data';
    msgDiv.style.cssText = 'text-align: center; padding: 40px 20px; color: var(--text-secondary); font-size: 14px;';
    msgDiv.textContent = message;
    container.appendChild(msgDiv);
}

function removeChartNoDataMessage(chartId) {
    const canvas = document.getElementById(chartId);
    if (!canvas) return;
    const container = canvas.parentElement;
    if (!container) return;
    const msgDiv = container.querySelector('.chart-no-data');
    if (msgDiv) msgDiv.remove();
}

function updateChartHeaders(equipmentId) {
    // Update Sensor Trends header
    const trendsHeader = document.querySelector('#trendsChart')?.closest('.chart-container')?.querySelector('.chart-header h3');
    if (trendsHeader) {
        trendsHeader.textContent = `Sensor Trends (Last 7 Days) - ${equipmentId}`;
    }
    
    // Update Health Score header
    const healthHeader = document.querySelector('#healthChart')?.closest('.chart-container')?.querySelector('.chart-header h3');
    if (healthHeader) {
        healthHeader.textContent = `Health Score Over Time (ML Predictions) - ${equipmentId}`;
    }
}

function updateTrendsChart(data, equipmentId = null) {
    // Throttle chart updates to prevent janky behavior
    const now = Date.now();
    if (now - lastTrendsUpdate < CHART_UPDATE_THROTTLE && trendsChart) {
        console.log('[Charts] Throttling trends chart update');
        return;
    }
    lastTrendsUpdate = now;

    const ctx = document.getElementById('trendsChart')?.getContext('2d');
    if (!ctx) {
        console.warn('Trends chart canvas not found');
        return;
    }

    if (!data.timestamps || data.timestamps.length === 0) {
        console.warn('No data for trends chart');
        clearTrendsChart();
        const eqLabel = equipmentId ? ` for ${equipmentId}` : '';
        showChartNoDataMessage('trendsChart', `No sensor data available${eqLabel}. Data is being generated in the background.`);
        return;
    }

    // Remove any no-data message
    removeChartNoDataMessage('trendsChart');

    if (trendsChart) trendsChart.destroy();

    // Format timestamps for display
    const labels = data.timestamps.map(t => {
        const date = new Date(t);
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' +
            date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    });

    trendsChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Temperature (°C)',
                    data: data.temperature,
                    borderColor: '#ef4444',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    tension: 0.4,
                    borderWidth: 2.5,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                    pointHitRadius: 8,
                    fill: false,
                    spanGaps: true
                },
                {
                    label: 'Vibration',
                    data: data.vibration,
                    borderColor: '#f59e0b',
                    backgroundColor: 'rgba(245, 158, 11, 0.1)',
                    tension: 0.4,
                    borderWidth: 2.5,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                    yAxisID: 'y1',
                    fill: false,
                    spanGaps: true
                },
                {
                    label: 'Pressure (PSI)',
                    data: data.pressure,
                    borderColor: '#6366f1',
                    backgroundColor: 'rgba(99, 102, 241, 0.1)',
                    tension: 0.4,
                    borderWidth: 2.5,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            plugins: {
                title: {
                    display: equipmentId ? true : false,
                    text: equipmentId ? `Sensor Data: ${equipmentId}` : '',
                    color: '#e2e8f0',
                    font: { size: 14, weight: '500' },
                    padding: { bottom: 10 }
                },
                legend: {
                    display: true,
                    position: 'top',
                    labels: { color: '#e2e8f0', usePointStyle: true, pointStyle: 'circle', padding: 15 }
                }
            },
            scales: {
                y: {
                    beginAtZero: false,
                    position: 'left',
                    title: { display: true, text: 'Temp / Pressure', color: '#94a3b8' },
                    grid: { color: 'rgba(148, 163, 184, 0.1)' },
                    ticks: { color: '#94a3b8' }
                },
                y1: {
                    type: 'linear',
                    display: true,
                    position: 'right',
                    title: { display: true, text: 'Vibration', color: '#94a3b8' },
                    grid: { drawOnChartArea: false },
                    ticks: { color: '#94a3b8' }
                },
                x: {
                    grid: { color: 'rgba(148, 163, 184, 0.05)' },
                    ticks: { color: '#94a3b8', maxRotation: 45, maxTicksLimit: 12 }
                }
            }
        }
    });
}

function updateHealthChart(timestamps, healthScores, equipmentId = null) {
    // Throttle chart updates to prevent janky behavior
    const now = Date.now();
    if (now - lastHealthUpdate < CHART_UPDATE_THROTTLE && healthChart) {
        console.log('[Charts] Throttling health chart update');
        return;
    }
    lastHealthUpdate = now;

    const canvas = document.getElementById('healthChart');
    if (!canvas) {
        console.error('[Charts] Health chart canvas element not found in DOM');
        return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
        console.error('[Charts] Could not get 2D context from health chart canvas');
        return;
    }

    if (!timestamps || timestamps.length === 0 || !healthScores || healthScores.length === 0) {
        console.warn('[Charts] No data for health chart - timestamps:', timestamps?.length, 'scores:', healthScores?.length);
        clearHealthChart();
        const eqLabel = equipmentId ? ` for ${equipmentId}` : '';
        showChartNoDataMessage('healthChart', `No ML predictions available${eqLabel}. Train models and generate data to see predictions.`);
        return;
    }

    if (timestamps.length !== healthScores.length) {
        console.warn(`[Charts] Mismatch: ${timestamps.length} timestamps but ${healthScores.length} scores`);
        // Use the minimum length
        const minLen = Math.min(timestamps.length, healthScores.length);
        timestamps.splice(minLen);
        healthScores.splice(minLen);
    }

    console.log(`[Charts] Updating health chart with ${timestamps.length} data points for ${equipmentId || 'unknown equipment'}`);
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            location: 'script.js:updateHealthChart',
            message: 'updateHealthChart called',
            data: { points: timestamps.length, equipmentId },
            timestamp: Date.now(),
            runId: 'graphs_initial',
            hypothesisId: 'H3'
        })
    }).catch(() => {});
    // #endregion

    // Remove any no-data message
    removeChartNoDataMessage('healthChart');

    // Ensure canvas is visible and properly sized - do this FIRST
    const chartContainer = canvas.closest('.chart-container');
    if (chartContainer) {
        chartContainer.style.display = 'block';
        chartContainer.style.visibility = 'visible';
        chartContainer.style.opacity = '1';
        chartContainer.style.height = '400px';
        chartContainer.style.minHeight = '400px';
    }
    canvas.style.display = 'block';
    canvas.style.visibility = 'visible';
    canvas.style.opacity = '1';
    canvas.style.width = '100%';
    canvas.style.height = '350px';

    // If chart exists and has similar data, just update it instead of recreating
    if (healthChart && healthChart.data && healthChart.data.labels && healthChart.data.labels.length > 0) {
        const existingDataCount = healthChart.data.labels.length;
        const newDataCount = timestamps.length;
        
        // If data count is similar (within 10%), just update the chart
        if (Math.abs(existingDataCount - newDataCount) / Math.max(existingDataCount, newDataCount) < 0.1) {
            console.log('[Charts] Chart exists with similar data, updating instead of recreating');
            try {
                // Format timestamps for display
                const labels = timestamps.map(t => {
                    const date = new Date(t);
                    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' +
                        date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                });
                
                healthChart.data.labels = labels;
                healthChart.data.datasets[0].data = healthScores;
                healthChart.update('none');
                
                // Ensure visibility
                if (chartContainer) {
                    chartContainer.style.display = 'block';
                    chartContainer.style.visibility = 'visible';
                    chartContainer.style.opacity = '1';
                }
                canvas.style.display = 'block';
                canvas.style.visibility = 'visible';
                canvas.style.opacity = '1';
                
                console.log('[Charts] Health chart updated successfully');
                // #region agent log
                fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        location: 'script.js:updateHealthChart',
                        message: 'healthChart updated (reuse)',
                        data: { points: labels.length, equipmentId },
                        timestamp: Date.now(),
                        runId: 'graphs_initial',
                        hypothesisId: 'H3_reuse'
                    })
                }).catch(() => {});
                // #endregion
                return;
            } catch (e) {
                console.warn('[Charts] Error updating existing chart, will recreate:', e);
            }
        }
    }

    // Only destroy existing chart if it exists and we need to recreate
    if (healthChart) {
        try {
            healthChart.destroy();
        } catch (e) {
            console.warn('[Charts] Error destroying existing health chart:', e);
        }
        healthChart = null;
    }

    // Format timestamps for display
    const labels = timestamps.map(t => {
        const date = new Date(t);
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' +
            date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    });

    // Create gradient for fill
    const gradient = ctx.createLinearGradient(0, 0, 0, 400);
    gradient.addColorStop(0, 'rgba(16, 185, 129, 0.3)');
    gradient.addColorStop(1, 'rgba(16, 185, 129, 0.05)');

    healthChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Health Score',
                data: healthScores,
                borderColor: '#10b981',
                backgroundColor: gradient,
                fill: true,
                tension: 0.4,
                borderWidth: 3,
                pointRadius: 0,
                pointHoverRadius: 5,
                pointHoverBorderWidth: 2,
                pointHoverBorderColor: '#10b981',
                pointHoverBackgroundColor: '#ffffff',
                spanGaps: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            plugins: {
                title: {
                    display: equipmentId ? true : false,
                    text: equipmentId ? `ML Health Score Predictions: ${equipmentId}` : '',
                    color: '#e2e8f0',
                    font: { size: 14, weight: '500' },
                    padding: { bottom: 10 }
                },
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: '#e2e8f0',
                        usePointStyle: true,
                        pointStyle: 'circle',
                        padding: 15,
                        font: {
                            size: 12,
                            weight: '500'
                        }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(15, 23, 42, 0.95)',
                    titleColor: '#f8fafc',
                    bodyColor: '#e2e8f0',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: true,
                    callbacks: {
                        label: function (context) {
                            const value = context.parsed.y;
                            if (value !== null) {
                                return `Health Score: ${(value * 100).toFixed(1)}%`;
                            }
                            return 'Health Score: N/A';
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 1,
                    title: {
                        display: true,
                        text: 'Health Score (0.0 - 1.0)',
                        color: '#94a3b8',
                        font: {
                            size: 12,
                            weight: '500'
                        }
                    },
                    grid: {
                        color: 'rgba(148, 163, 184, 0.1)',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        font: {
                            size: 11
                        },
                        callback: function (value) {
                            return (value * 100).toFixed(0) + '%';
                        }
                    }
                },
                x: {
                    grid: {
                        color: 'rgba(148, 163, 184, 0.05)',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        maxRotation: 45,
                        minRotation: 0,
                        maxTicksLimit: 12,
                        font: {
                            size: 10
                        }
                    }
                }
            }
        }
    });
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/c3147815-2298-41f2-bf10-a85244752f5f', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            location: 'script.js:updateHealthChart',
            message: 'healthChart created',
            data: { points: labels.length, equipmentId },
            timestamp: Date.now(),
            runId: 'graphs_initial',
            hypothesisId: 'H3_create'
        })
    }).catch(() => {});
    // #endregion

    // Force chart update and ensure it's visible
    try {
        // Use requestAnimationFrame to ensure DOM is ready
        requestAnimationFrame(() => {
            if (healthChart) {
                healthChart.update('none'); // 'none' mode for instant update
                console.log('[Charts] Health chart created and updated successfully');
                
                // Ensure visibility is maintained - set multiple times to prevent override
                if (chartContainer) {
                    chartContainer.style.setProperty('display', 'block', 'important');
                    chartContainer.style.setProperty('visibility', 'visible', 'important');
                    chartContainer.style.setProperty('opacity', '1', 'important');
                    chartContainer.style.setProperty('height', '400px', 'important');
                    chartContainer.style.setProperty('min-height', '400px', 'important');
                }
                canvas.style.setProperty('display', 'block', 'important');
                canvas.style.setProperty('visibility', 'visible', 'important');
                canvas.style.setProperty('opacity', '1', 'important');
                canvas.style.setProperty('width', '100%', 'important');
                canvas.style.setProperty('height', '350px', 'important');
            }
        });
        
        // Persistent visibility check - run multiple times to ensure stability
        const visibilityCheck = () => {
            if (!healthChart) {
                return;
            }
            
            if (canvas && (canvas.offsetParent === null || canvas.style.display === 'none' || canvas.style.visibility === 'hidden')) {
                console.warn('[Charts] Chart canvas is not visible, forcing visibility');
                if (chartContainer) {
                    chartContainer.style.setProperty('display', 'block', 'important');
                    chartContainer.style.setProperty('visibility', 'visible', 'important');
                    chartContainer.style.setProperty('opacity', '1', 'important');
                    chartContainer.style.setProperty('height', '400px', 'important');
                }
                canvas.style.setProperty('display', 'block', 'important');
                canvas.style.setProperty('visibility', 'visible', 'important');
                canvas.style.setProperty('opacity', '1', 'important');
                
                // Try to update the chart again
                if (healthChart) {
                    try {
                        healthChart.update('none');
                    } catch (e) {
                        console.warn('[Charts] Error updating chart in visibility check:', e);
                    }
                }
            }
        };
        
        // Check immediately and after delays
        setTimeout(visibilityCheck, 100);
        setTimeout(visibilityCheck, 500);
        setTimeout(visibilityCheck, 1000);
        
        // Set up periodic check to maintain visibility (every 2 seconds for first 10 seconds)
        let checkCount = 0;
        const periodicCheck = setInterval(() => {
            checkCount++;
            visibilityCheck();
            if (checkCount >= 5) { // Stop after 5 checks (10 seconds)
                clearInterval(periodicCheck);
                console.log('[Charts] Health chart visibility checks completed');
            }
        }, 2000);
        
    } catch (updateError) {
        console.error('[Charts] Error updating health chart:', updateError);
        // Try to recreate if update failed
        if (!healthChart && timestamps.length > 0) {
            console.log('[Charts] Attempting to recreate health chart after error');
            setTimeout(() => updateHealthChart(timestamps, healthScores, equipmentId), 500);
        }
    }
}

// Removed calculateHealthScores - now using real prediction data

// ==================== Model Training ====================

async function trainModels() {
    if (!backendConnected) {
        showToast('Backend not connected.', 'error');
        return;
    }

    try {
        showLoading();
        showToast('Training models... This may take a few minutes.', 'success');

        const response = await fetch(`${API_BASE_URL}/models/train`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model_type: 'all' })
        });

        const data = await response.json();

        if (response.ok) {
            showToast('Models trained successfully!', 'success');
            // Reload model accuracy
            if (typeof loadModelAccuracy === 'function') loadModelAccuracy();
            if (currentModule === 'dashboard') loadDashboardData();
        } else {
            showToast(data.error || 'Error training models', 'error');
        }

        hideLoading();
    } catch (error) {
        console.error('Error training models:', error);
        showToast('Error training models', 'error');
        hideLoading();
    }
}
window.trainModels = trainModels;

// ==================== Model Accuracy ====================

async function loadModelAccuracy() {
    try {
        const response = await fetch(`${API_BASE_URL}/models/accuracy`);
        if (!response.ok) return;

        const data = await response.json();

        const container = document.getElementById('modelAccuracyContainer');
        if (!container) return;

        let html = '';
        for (const [name, metrics] of Object.entries(data)) {
            const displayName = name.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

            if (metrics.model_type === 'health') {
                const acc = metrics.accuracy ? (metrics.accuracy * 100).toFixed(1) : 'N/A';
                const prec = metrics.precision ? (metrics.precision * 100).toFixed(1) : 'N/A';
                const rec = metrics.recall ? (metrics.recall * 100).toFixed(1) : 'N/A';
                const f1 = metrics.f1_score ? (metrics.f1_score * 100).toFixed(1) : 'N/A';
                html += `
                    <div class="model-metric-card">
                        <h4>${displayName}</h4>
                        <div class="metric-grid">
                            <div class="metric"><span class="metric-label">Accuracy</span><span class="metric-value accent">${acc}%</span></div>
                            <div class="metric"><span class="metric-label">Precision</span><span class="metric-value">${prec}%</span></div>
                            <div class="metric"><span class="metric-label">Recall</span><span class="metric-value">${rec}%</span></div>
                            <div class="metric"><span class="metric-label">F1 Score</span><span class="metric-value">${f1}%</span></div>
                        </div>
                    </div>
                `;
            } else {
                const mse = metrics.mse ? metrics.mse.toFixed(2) : 'N/A';
                const mae = metrics.mae ? metrics.mae.toFixed(2) : 'N/A';
                html += `
                    <div class="model-metric-card">
                        <h4>${displayName}</h4>
                        <div class="metric-grid">
                            <div class="metric"><span class="metric-label">MSE</span><span class="metric-value">${mse}</span></div>
                            <div class="metric"><span class="metric-label">MAE</span><span class="metric-value accent">${mae}</span></div>
                        </div>
                    </div>
                `;
            }
        }

        container.innerHTML = html || '<p style="color: var(--text-secondary);">No trained models yet. Click "Train Models" to start.</p>';
    } catch (error) {
        console.error('Error loading model accuracy:', error);
    }
}
window.loadModelAccuracy = loadModelAccuracy;

// ==================== Data Generation ====================

async function generateSampleData() {
    if (!backendConnected) {
        showToast('Backend not connected.', 'error');
        return;
    }

    try {
        showLoading();
        showToast('Generating sample data...', 'success');

        const response = await fetch(`${API_BASE_URL}/generate-data`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ n_samples: 1000 })
        });

        const data = await response.json();

        if (response.ok) {
            showToast(`Generated ${data.samples} samples!`, 'success');
            setTimeout(() => loadDashboardData(), 1000);
        } else {
            showToast(data.error || 'Error generating data', 'error');
        }

        hideLoading();
    } catch (error) {
        console.error('Error generating data:', error);
        showToast('Error generating data', 'error');
        hideLoading();
    }
}

async function loadMoreSensorData() {
    showToast('Loading more data...', 'success');
    await loadSensorData(document.getElementById('equipmentSelect').value);
}

// ==================== Utilities ====================

function formatDateTime(dateString) {
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
}

function showLoading(message = 'Processing...', percentage = null) {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) {
        overlay.classList.remove('hidden');
        const textEl = overlay.querySelector('p');
        if (textEl) {
            if (percentage !== null) {
                textEl.innerHTML = `${message}<br><small style="color: #94a3b8;">${percentage}% Complete</small>`;
            } else {
                textEl.textContent = message;
            }
        }
    }
}

function hideLoading() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) overlay.classList.add('hidden');
}

function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.remove('hidden');
    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.classList.add('hidden'), 300);
    }, 3000);
}

// ==================== UI Enhancements ====================

function initFormEnhancements() {
    const form = document.querySelector('.premium-form');
    if (!form) return;

    const inputs = form.querySelectorAll('input, select, textarea');

    inputs.forEach(input => {
        // Add focus effects
        input.addEventListener('focus', () => {
            const group = input.closest('.form-group');
            if (group) group.classList.add('focused');
        });

        input.addEventListener('blur', () => {
            const group = input.closest('.form-group');
            if (group) {
                group.classList.remove('focused');
                // Basic validation cue on blur
                if (input.hasAttribute('required') && !input.value) {
                    input.style.borderColor = 'var(--danger-color)';
                } else if (input.value) {
                    input.style.borderColor = 'var(--success-color)';
                    setTimeout(() => {
                        input.style.borderColor = ''; // Revert to default after visual cue
                    }, 2000);
                }
            }
        });

        // Real-time validation for specific fields
        if (input.id === 'eqId') {
            input.addEventListener('input', () => {
                const val = input.value.trim();
                const helpText = input.nextElementSibling;
                if (helpText && helpText.classList.contains('help-text')) {
                    if (val.length > 0 && !/^[A-Z0-9-]+$/i.test(val)) {
                        helpText.textContent = 'Only alphanumeric characters and hyphens allowed';
                        helpText.style.color = 'var(--danger-color)';
                    } else {
                        helpText.textContent = 'Unique identification for the unit';
                        helpText.style.color = '';
                    }
                }
            });
        }
    });
}

// Ensure enhancements are initialized
document.addEventListener('DOMContentLoaded', () => {
    // Other init calls...
    setTimeout(initFormEnhancements, 500);
});

// Make functions globally available for modules.js
window.loadDashboardData = loadDashboardData;
window.loadModelAccuracy = loadModelAccuracy;
window.showToast = showToast;
window.showLoading = showLoading;
window.hideLoading = hideLoading;
window.initFormEnhancements = initFormEnhancements;
