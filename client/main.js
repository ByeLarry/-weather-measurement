console.log('Chart.js загружен:', typeof Chart !== 'undefined');
console.log('Socket.IO загружен:', typeof io !== 'undefined');
console.log('Axios загружен:', typeof axios !== 'undefined');

window.addEventListener('load', function() {
    if (typeof Chart === 'undefined') {
        console.error('Chart.js не загружен!');
        document.body.innerHTML = '<div class="alert alert-danger m-4">Ошибка загрузки Chart.js библиотеки</div>';
        return;
    }

    setTimeout(() => {
        window.dashboard = new SensorDashboard();
    }, 100);
});