let timerId = null;

self.onmessage = (e) => {
  const data = e.data || {};
  if (data.cmd === 'start') {
    if (timerId !== null) clearInterval(timerId);
    const ms = Math.max(16, Number(data.intervalMs) || 33);
    timerId = setInterval(() => {
      self.postMessage('tick');
    }, ms);
  } else if (data.cmd === 'stop') {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }
};
