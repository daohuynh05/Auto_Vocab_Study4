export function sendRuntimeMessage(type, payload = {}, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Message timeout (${type})`));
      }
    }, timeoutMs);

    try {
      chrome.runtime.sendMessage({ type, payload }, (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          reject(new Error(lastErr.message || 'Runtime messaging error'));
          return;
        }
        resolve(response);
      });
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    }
  });
}

export function sendTabMessage(tabId, type, payload = {}, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Tab message timeout (${type})`));
      }
    }, timeoutMs);

    try {
      chrome.tabs.sendMessage(tabId, { type, payload }, (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          reject(new Error(lastErr.message || 'Tab messaging error'));
          return;
        }
        resolve(response);
      });
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    }
  });
}
