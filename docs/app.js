function showToday() {
  document.getElementById('today').textContent = new Intl.DateTimeFormat('bg-BG', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date())
}

showToday()
// Приложението може да стои отворено през полунощ
document.addEventListener('visibilitychange', showToday)

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js')
}
