class SensorDashboard {
    constructor() {
        this.socket = null;
        this.charts = {};
        this.selectedSensorId = '';
        this.sensorsData = new Map();
        this.isConnected = false;
        this.refreshInterval = null;

        this.init();
    }

    init() {
        this.setupWebSocket();
        this.setupCharts();
        this.setupEventListeners();
        this.startClock();
        this.loadInitialData();

        this.refreshInterval = setInterval(() => {
            if (this.selectedSensorId) {
                this.loadSensorData(this.selectedSensorId);
            }
        }, 30000);
    }

    setupWebSocket() {
        this.socket = io('http://localhost:3000/sensors');

        this.socket.on('connect', () => {
            console.log('✅ WebSocket подключен');
            this.updateConnectionStatus(true);
            this.logEvent('Подключение к серверу установлено', 'success');
            this.socket.emit('get_sensors_list');
        });

        this.socket.on('disconnect', () => {
            console.log('❌ WebSocket отключен');
            this.updateConnectionStatus(false);
            this.logEvent('Соединение с сервером потеряно', 'error');
        });

        this.socket.on('sensors_list', (response) => {
            console.log('📋 Получен список датчиков:', response);
            this.updateSensorsList(response.data);
        });

        this.socket.on('historical_data', (response) => {
            console.log('📊 Получены исторические данные:', response);
            this.updateChartsWithData(response.data);
            this.updateStats(response.data);
            this.logEvent(`Загружено ${response.data.length} измерений для ${response.sensorId}`, 'info');
        });

        this.socket.on('new_measurement', (response) => {
            console.log('🔄 Новое измерение:', response);
            this.addRealtimeData(response.data);
            this.logEvent(`Новые данные от ${response.sensorId}`, 'success');
        });

        this.socket.on('global_measurement', (response) => {
            console.log('🌐 Глобальное измерение:', response);
            this.updateGlobalStats(response.data);
            this.refreshData();
        });

        this.socket.on('error', (error) => {
            console.error('🚨 Ошибка WebSocket:', error);
            this.logEvent(`Ошибка: ${error.message}`, 'error');
        });
    }

    setupCharts() {
        Chart.helpers.each(Chart.instances, function(instance) {
            instance.destroy();
        });

        this.charts = {};

        const chartOptions = {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    type: 'time',
                    time: {
                        displayFormats: {
                            minute: 'HH:mm',
                            hour: 'HH:mm',
                            day: 'MM-dd HH:mm'
                        }
                    },
                    grid: {
                        color: 'rgba(0,0,0,0.1)'
                    }
                },
                y: {
                    grid: {
                        color: 'rgba(0,0,0,0.1)'
                    }
                }
            },
            plugins: {
                legend: {
                    position: 'top',
                },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                }
            },
            interaction: {
                mode: 'nearest',
                axis: 'x',
                intersect: false
            }
        };

        const tempCanvas = document.getElementById('temperatureChart');
        if (tempCanvas) {
            const ctx = tempCanvas.getContext('2d');
            this.charts.temperature = new Chart(ctx, {
                type: 'line',
                data: { datasets: [] },
                options: {
                    ...chartOptions,
                    scales: {
                        ...chartOptions.scales,
                        y: {
                            ...chartOptions.scales.y,
                            title: {
                                display: true,
                                text: 'Температура (°C)'
                            }
                        }
                    }
                }
            });
        }

        const humiCanvas = document.getElementById('humidityChart');
        if (humiCanvas) {
            const ctx = humiCanvas.getContext('2d');
            this.charts.humidity = new Chart(ctx, {
                type: 'line',
                data: { datasets: [] },
                options: {
                    ...chartOptions,
                    scales: {
                        ...chartOptions.scales,
                        y: {
                            ...chartOptions.scales.y,
                            min: 0,
                            max: 100,
                            title: {
                                display: true,
                                text: 'Влажность (%)'
                            }
                        }
                    }
                }
            });
        }

        const illumCanvas = document.getElementById('illuminanceChart');
        if (illumCanvas) {
            const ctx = illumCanvas.getContext('2d');
            this.charts.illuminance = new Chart(ctx, {
                type: 'line',
                data: { datasets: [] },
                options: {
                    ...chartOptions,
                    scales: {
                        ...chartOptions.scales,
                        y: {
                            ...chartOptions.scales.y,
                            min: 0,
                            title: {
                                display: true,
                                text: 'Освещенность (лк)'
                            }
                        }
                    }
                }
            });
        }

        const pressCanvas = document.getElementById('pressureChart');
        if (pressCanvas) {
            const ctx = pressCanvas.getContext('2d');
            this.charts.pressure = new Chart(ctx, {
                type: 'line',
                data: { datasets: [] },
                options: {
                    ...chartOptions,
                    scales: {
                        ...chartOptions.scales,
                        y: {
                            ...chartOptions.scales.y,
                            title: {
                                display: true,
                                text: 'Давление (гПа)'
                            }
                        }
                    }
                }
            });
        }

        console.log('Графики инициализированы:', Object.keys(this.charts));
    }


    setupEventListeners() {
        document.getElementById('sensorSelect').addEventListener('change', (e) => {
            this.selectedSensorId = e.target.value;
            if (this.selectedSensorId) {
                this.loadSensorData(this.selectedSensorId);
                this.socket.emit('subscribe_sensor', { sensorId: this.selectedSensorId });
                this.highlightSensorCard(this.selectedSensorId);
            } else {
                this.loadAllSensorsData();
                this.clearSensorHighlight();
            }
        });

        document.getElementById('timeRangeSelect').addEventListener('change', () => {
            if (this.selectedSensorId) {
                this.loadSensorData(this.selectedSensorId);
            } else {
                this.loadAllSensorsData();
            }
        });

        document.getElementById('refreshBtn').addEventListener('click', () => {
            this.refreshData();
        });

        document.getElementById('exportBtn').addEventListener('click', () => {
            this.exportData();
        });

        document.getElementById('clearLogBtn').addEventListener('click', () => {
            document.getElementById('logContainer').innerHTML = '';
        });
    }

    async loadInitialData() {
        try {
            this.showLoading(true);

            const response = await axios.get('http://localhost:3000/api/measurements/sensors');
            this.updateSensorsList(response.data.data);

            await this.loadAllSensorsData();

        } catch (error) {
            console.error('Ошибка загрузки данных:', error);
            this.logEvent('Ошибка загрузки начальных данных', 'error');
        } finally {
            this.showLoading(false);
        }
    }

    async loadSensorData(sensorId) {
        try {
            const timeRange = document.getElementById('timeRangeSelect').value;
            const { from, to } = this.getTimeRange(timeRange);

            const response = await axios.get('http://localhost:3000/api/measurements', {
                params: {
                    sensorId: sensorId,
                    from: from,
                    to: to,
                    limit: 1000
                }
            });

            if (response.data && response.data.data) {
                this.updateChartsWithData(response.data.data, sensorId);
                this.updateStats(response.data.data, sensorId);
            }

        } catch (error) {
            console.error('Ошибка загрузки данных датчика:', error);
            this.logEvent(`Ошибка загрузки данных для ${sensorId}`, 'error');
        }
    }


    async loadAllSensorsData() {
        try {
            const timeRange = document.getElementById('timeRangeSelect').value;
            const { from, to } = this.getTimeRange(timeRange);

            const response = await axios.get('http://localhost:3000/api/measurements', {
                params: {
                    from: from,
                    to: to,
                    limit: 5000
                }
            });

            if (response.data && response.data.data) {
                this.updateChartsWithData(response.data.data);
                this.updateStats(response.data.data);
            } else {
                console.warn('Неверная структура ответа:', response.data);
            }

        } catch (error) {
            console.error('Ошибка загрузки всех данных:', error);
            this.logEvent('Ошибка загрузки данных всех датчиков', 'error');
        }
    }


    getTimeRange(range) {
        const now = new Date();
        const to = now.toISOString();
        let from;

        switch (range) {
            case '1h':
                from = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
                break;
            case '6h':
                from = new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString();
                break;
            case '24h':
                from = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
                break;
            case '7d':
                from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
                break;
            case '30d':
                from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
                break;
            default:
                from = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
        }

        return { from, to };
    }

    updateChartsWithData(measurements, filterSensorId = null) {
        if (!measurements || measurements.length === 0) {
            console.warn('Нет данных для обновления графиков');
            return;
        }

        const sensorGroups = this.groupMeasurementsBySensor(measurements, filterSensorId);

        Object.keys(this.charts).forEach(field => {
            const chart = this.charts[field];

            if (!chart) {
                console.warn(`График ${field} не найден`);
                return;
            }

            chart.data.datasets = [];

            const colors = this.getChartColors();
            let colorIndex = 0;

            for (const [sensorId, data] of sensorGroups.entries()) {
                const filteredData = data
                    .filter(m => m[field] !== undefined && m[field] !== null)
                    .map(m => ({
                        x: new Date(m.timestamp),
                        y: m[field]
                    }))
                    .sort((a, b) => a.x - b.x);

                if (filteredData.length > 0) {
                    chart.data.datasets.push({
                        label: this.getSensorDisplayName(sensorId),
                        data: filteredData,
                        borderColor: colors[colorIndex % colors.length],
                        backgroundColor: colors[colorIndex % colors.length] + '20',
                        tension: 0.1,
                        fill: false,
                        pointRadius: 2,
                        pointHoverRadius: 5
                    });
                    colorIndex++;
                }
            }

            chart.update();
        });
    }

    groupMeasurementsBySensor(measurements, filterSensorId = null) {
        const groups = new Map();

        if (!measurements || !Array.isArray(measurements)) {
            return groups;
        }

        measurements.forEach(measurement => {
            const sensorId = measurement?.metadata?.sensorId;

            if (!sensorId || (filterSensorId && sensorId !== filterSensorId)) {
                return;
            }

            if (!groups.has(sensorId)) {
                groups.set(sensorId, []);
            }
            groups.get(sensorId).push(measurement);
        });

        return groups;
    }


    addRealtimeData(measurement) {
        const sensorId = measurement.metadata?.sensorId;

        if (!sensorId) return;

        if (this.selectedSensorId && sensorId !== this.selectedSensorId) {
            return;
        }

        const timestamp = new Date(measurement.timestamp);

        Object.keys(this.charts).forEach(field => {
            if (measurement[field] !== undefined && measurement[field] !== null) {
                const chart = this.charts[field];

                let dataset = chart.data.datasets.find(ds =>
                    ds.label === this.getSensorDisplayName(sensorId)
                );

                if (!dataset) {
                    const colors = this.getChartColors();
                    dataset = {
                        label: this.getSensorDisplayName(sensorId),
                        data: [],
                        borderColor: colors[chart.data.datasets.length % colors.length],
                        backgroundColor: colors[chart.data.datasets.length % colors.length] + '20',
                        tension: 0.1,
                        fill: false,
                        pointRadius: 2,
                        pointHoverRadius: 5
                    };
                    chart.data.datasets.push(dataset);
                }

                dataset.data.push({
                    x: timestamp,
                    y: measurement[field]
                });

                if (dataset.data.length > 100) {
                    dataset.data.shift();
                }

                chart.update('none');
            }
        });

        this.updateRealtimeStats(measurement);
    }

    updateSensorsList(sensors) {
        const select = document.getElementById('sensorSelect');
        const container = document.getElementById('sensorsContainer');

        select.innerHTML = '<option value="">Все датчики</option>';

        container.innerHTML = '';

        sensors.forEach(sensor => {
            const option = document.createElement('option');
            option.value = sensor.sensorId;
            option.textContent = this.getSensorDisplayName(sensor.sensorId);
            select.appendChild(option);

            const card = this.createSensorCard(sensor);
            container.appendChild(card);

            this.sensorsData.set(sensor.sensorId, sensor);
        });
    }

    createSensorCard(sensor) {
        const col = document.createElement('div');
        col.className = 'col-md-6 col-lg-4';

        const lastSeen = new Date(sensor.lastSeen);
        const isOnline = (Date.now() - lastSeen.getTime()) < 5 * 60 * 1000;

        col.innerHTML = `
            <div class="sensor-card card h-100" data-sensor-id="${sensor.sensorId}">
                <div class="card-body">
                    <div class="d-flex justify-content-between align-items-start mb-2">
                        <h6 class="card-title mb-0">
                            <i class="fas fa-microchip me-2"></i>
                            ${this.getSensorDisplayName(sensor.sensorId)}
                        </h6>
                        <span class="badge ${isOnline ? 'bg-success' : 'bg-secondary'}">
                            ${isOnline ? 'Online' : 'Offline'}
                        </span>
                    </div>
                    <p class="card-text text-muted small">
                        <i class="fas fa-map-marker-alt me-1"></i>
                        ${sensor.location || 'Не указано'}
                    </p>
                    <p class="card-text small">
                        <i class="fas fa-clock me-1"></i>
                        Последние данные: ${lastSeen.toLocaleString('ru-RU')}
                    </p>
                    <div class="row text-center">
                        <div class="col-6">
                            <small class="text-muted">Измерений</small>
                            <div class="fw-bold">${sensor.measurementCount || 0}</div>
                        </div>
                        <div class="col-6">
                            <small class="text-muted">Тип</small>
                            <div class="fw-bold small">${sensor.deviceType || 'Датчик'}</div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        col.querySelector('.sensor-card').addEventListener('click', () => {
            this.selectSensor(sensor.sensorId);
        });

        return col;
    }

    selectSensor(sensorId) {
        document.getElementById('sensorSelect').value = sensorId;
        this.selectedSensorId = sensorId;
        this.loadSensorData(sensorId);
        this.socket.emit('subscribe_sensor', { sensorId: sensorId });
        this.highlightSensorCard(sensorId);
    }

    highlightSensorCard(sensorId) {
        document.querySelectorAll('.sensor-card').forEach(card => {
            card.classList.remove('active');
        });

        const card = document.querySelector(`[data-sensor-id="${sensorId}"]`);
        if (card) {
            card.classList.add('active');
        }
    }

    clearSensorHighlight() {
        document.querySelectorAll('.sensor-card').forEach(card => {
            card.classList.remove('active');
        });
    }

    updateStats(measurements, filterSensorId = null) {
        const container = document.getElementById('statsContainer');

        if (measurements.length === 0) {
            container.innerHTML = '<div class="col-12 text-center text-muted">Нет данных для отображения</div>';
            return;
        }

        const filteredData = filterSensorId
            ? measurements.filter(m => m.metadata?.sensorId === filterSensorId)
            : measurements;

        const stats = this.calculateStats(filteredData);

        container.innerHTML = `
            <div class="metric-card fadeIn">
                <div class="metric-icon temp-color">
                    <i class="fas fa-thermometer-half"></i>
                </div>
                <div class="metric-value temp-color">${stats.temperature.current || '--'}</div>
                <div class="metric-label">Температура °C</div>
                <small class="text-muted">
                    Мин: ${stats.temperature.min || '--'} | 
                    Макс: ${stats.temperature.max || '--'}
                </small>
            </div>
            
            <div class="metric-card fadeIn">
                <div class="metric-icon humidity-color">
                    <i class="fas fa-tint"></i>
                </div>
                <div class="metric-value humidity-color">${stats.humidity.current || '--'}</div>
                <div class="metric-label">Влажность %</div>
                <small class="text-muted">
                    Мин: ${stats.humidity.min || '--'} | 
                    Макс: ${stats.humidity.max || '--'}
                </small>
            </div>
            
            <div class="metric-card fadeIn">
                <div class="metric-icon light-color">
                    <i class="fas fa-sun"></i>
                </div>
                <div class="metric-value light-color">${stats.illuminance.current || '--'}</div>
                <div class="metric-label">Освещенность лк</div>
                <small class="text-muted">
                    Мин: ${stats.illuminance.min || '--'} | 
                    Макс: ${stats.illuminance.max || '--'}
                </small>
            </div>
            
             <div class="metric-card fadeIn">
                <div class="metric-icon pressure-color">
                    <i class="fas fa-gauge-high"></i>
                </div>
                <div class="metric-value pressure-color">${stats.pressure.current || '--'}</div>
                <div class="metric-label">Давление гПа</div>
                <small class="text-muted">
                    Мин: ${stats.pressure.min || '--'} | 
                    Макс: ${stats.pressure.max || '--'}
                </small>
            </div>
        `;
    }

    calculateStats(measurements) {
        const stats = {
            temperature: { values: [] },
            humidity: { values: [] },
            illuminance: { values: [] },
            pressure: { values: [] }
        };

        measurements.forEach(m => {
            if (m.temperature !== undefined && m.temperature !== null) {
                stats.temperature.values.push(m.temperature);
            }
            if (m.humidity !== undefined && m.humidity !== null) {
                stats.humidity.values.push(m.humidity);
            }
            if (m.illuminance !== undefined && m.illuminance !== null) {
                stats.illuminance.values.push(m.illuminance);
            }
            if (m.pressure !== undefined && m.pressure !== null) {
                stats.pressure.values.push(m.pressure);
            }
        });

        Object.keys(stats).forEach(key => {
            const values = stats[key].values;
            if (values.length > 0) {
                stats[key].current = values[values.length - 1].toFixed(1);
                stats[key].min = Math.min(...values).toFixed(1);
                stats[key].max = Math.max(...values).toFixed(1);
                stats[key].avg = (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1);
            }
        });

        return stats;
    }

    updateRealtimeStats(measurement) {
        const fields = ['temperature', 'humidity', 'illuminance', 'pressure'];

        fields.forEach(field => {
            if (measurement[field] !== undefined && measurement[field] !== null) {
                const valueElement = document.querySelector(`.${field === 'illuminance' ? 'light' : field}-color .metric-value`);
                if (valueElement) {
                    valueElement.textContent = measurement[field].toFixed(1);
                    valueElement.classList.add('pulse');
                    setTimeout(() => valueElement.classList.remove('pulse'), 2000);
                }
            }
        });
    }

    updateGlobalStats(measurement) {
        if (!this.selectedSensorId) {
            this.updateRealtimeStats(measurement);
        }
    }

    updateConnectionStatus(connected) {
        const status = document.getElementById('connectionStatus');
        this.isConnected = connected;

        if (connected) {
            status.className = 'connection-status status-connected';
            status.innerHTML = '<i class="fas fa-wifi me-2"></i>Подключено';
        } else {
            status.className = 'connection-status status-disconnected';
            status.innerHTML = '<i class="fas fa-wifi me-2"></i>Отключено';
        }
    }

    startClock() {
        const updateClock = () => {
            const now = new Date();
            document.getElementById('currentTime').textContent = now.toLocaleString('ru-RU');
        };

        updateClock();
        setInterval(updateClock, 1000);
    }

    logEvent(message, type = 'info') {
        const logContainer = document.getElementById('logContainer');
        const timestamp = new Date().toLocaleTimeString('ru-RU');
        const icon = {
            'success': '✅',
            'error': '❌',
            'warning': '⚠️',
            'info': 'ℹ️'
        }[type] || 'ℹ️';

        const logEntry = document.createElement('div');
        logEntry.innerHTML = `[${timestamp}] ${icon} ${message}`;

        logContainer.appendChild(logEntry);
        logContainer.scrollTop = logContainer.scrollHeight;

        while (logContainer.children.length > 100) {
            logContainer.removeChild(logContainer.firstChild);
        }
    }

    showLoading(show) {
        const spinner = document.getElementById('loadingSpinner');
        spinner.style.display = show ? 'block' : 'none';
    }

    refreshData() {
        const btn = document.getElementById('refreshBtn');
        const icon = btn.querySelector('i');

        icon.classList.add('fa-spin');

        if (this.selectedSensorId) {
            this.loadSensorData(this.selectedSensorId);
        } else {
            this.loadAllSensorsData();
        }

        this.socket.emit('get_sensors_list');

        setTimeout(() => {
            icon.classList.remove('fa-spin');
        }, 1000);

        this.logEvent('Данные обновлены', 'success');
    }

    async exportData() {
        try {
            const timeRange = document.getElementById('timeRangeSelect').value;
            const { from, to } = this.getTimeRange(timeRange);

            const params = { from, to, limit: 10000 };
            if (this.selectedSensorId) {
                params.sensorId = this.selectedSensorId;
            }

            const response = await axios.get('http://localhost:3000/api/measurements', { params });

            const csv = this.convertToCSV(response.data.data);

            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const link = document.createElement('a');
            const url = URL.createObjectURL(blob);
            link.setAttribute('href', url);
            link.setAttribute('download', `sensor_data_${new Date().toISOString().split('T')[0]}.csv`);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            this.logEvent('Данные экспортированы в CSV', 'success');

        } catch (error) {
            console.error('Ошибка экспорта:', error);
            this.logEvent('Ошибка экспорта данных', 'error');
        }
    }

    convertToCSV(data) {
        if (data.length === 0) return '';

        const headers = [
            'Timestamp',
            'Sensor ID',
            'Device Type',
            'Location',
            'Temperature',
            'Humidity',
            'Illuminance',
            'Pressure'
        ];

        const rows = data.map(item => [
            new Date(item.timestamp).toISOString(),
            item.metadata?.sensorId || '',
            item.metadata?.deviceType || '',
            item.metadata?.location || '',
            item.temperature || '',
            item.humidity || '',
            item.illuminance || '',
            item.pressure || ''
        ]);

        return [headers, ...rows]
            .map(row => row.map(field => `"${field}"`).join(','))
            .join('\n');
    }

    getSensorDisplayName(sensorId) {
        if (!sensorId) {
            return 'Неизвестный датчик';
        }

        const id = String(sensorId);

        if (id.includes('ESP8266') || id.includes('Arduino')) {
            return 'Arduino ESP8266';
        } else if (id.includes('Weather_Station')) {
            return 'Метеостанция';
        } else if (id.includes('Kitchen')) {
            return 'Кухня';
        } else if (id.includes('Living_Room')) {
            return 'Гостиная';
        } else if (id.includes('Bedroom')) {
            return 'Спальня';
        } else if (id.includes('Outdoor')) {
            return 'Уличный датчик';
        }

        return sensorId;
    }

    getChartColors() {
        return [
            '#3498db',
            '#e74c3c',
            '#2ecc71',
            '#f39c12',
            '#9b59b6',
            '#1abc9c',
            '#34495e',
            '#e67e22'
        ];
    }

    destroy() {
        if (this.socket) {
            this.socket.disconnect();
        }

        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
        }

        if (this.charts) {
            Object.values(this.charts).forEach(chart => {
                if (chart && typeof chart.destroy === 'function') {
                    try {
                        chart.destroy();
                    } catch (error) {
                        console.error('Ошибка уничтожения графика:', error);
                    }
                }
            });
        }
    }

}

document.addEventListener('DOMContentLoaded', () => {
    window.dashboard = new SensorDashboard();
});

window.addEventListener('beforeunload', () => {
    if (window.dashboard) {
        window.dashboard.destroy();
    }
});
