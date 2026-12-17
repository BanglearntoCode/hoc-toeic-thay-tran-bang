// Đồng hồ đếm tiến cho chế độ luyện tập. Chỉ một interval cho mỗi đồng hồ; start() gọi nhiều lần không tạo thêm.
export function createTimer({ initialSeconds = 0, onTick } = {}) {
  let base = Math.max(0, Number(initialSeconds) || 0);   // số giây đã tính trước lần chạy hiện tại
  let startedAt = 0;                                     // performance.now() khi bắt đầu lần chạy hiện tại (0 = đang dừng)
  let iv = 0;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const elapsed = () => base + (startedAt ? (now() - startedAt) / 1000 : 0);
  const tick = () => onTick && onTick(Math.floor(elapsed()));
  return {
    start() {
      if (startedAt) return false;
      startedAt = now();
      if (!iv) iv = setInterval(tick, 1000);
      tick();
      return true;
    },
    stop() {
      if (startedAt) { base = elapsed(); startedAt = 0; }
      if (iv) { clearInterval(iv); iv = 0; }
      tick();
    },
    get running() { return !!startedAt; },
    get seconds() { return Math.floor(elapsed()); },
    reset(sec = 0) { this.stop(); base = sec; tick(); },
  };
}
