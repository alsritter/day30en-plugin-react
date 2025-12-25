// Configuration
const API_BASE_URL = 'https://day30en.xingsuancn.com';
const CACHE_DURATION = 1000 * 60 * 60 * 12; // 12 hours

const STORAGE_KEYS = {
  ACCESS_TOKEN: 'accessToken',
  DEVICE_ID: 'deviceId',
  VOCABULARY_WORDS_CACHE: 'vocabularyWordsCache',
  CACHE_TIMESTAMP: 'vocabularyCacheTimestamp',
  REVIEW_QUEUE: 'reviewQueue',
  REVIEW_INTERVAL: 'reviewInterval',
  REVIEW_ENABLED: 'reviewEnabled',
  CURRENT_REVIEW_WORD: 'currentReviewWord',
};

// Cache duration moved to top to avoid redeclaration
const SYNC_INTERVAL = 1000 * 60 * 60; // 1 hour
const DEFAULT_REVIEW_INTERVAL = 5; // Default review interval in minutes

// Initialize context menu
chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({
    id: 'addToVocabulary',
    title: '添加到 30Day English 词汇本',
    contexts: ['selection'],
  });

  // Initialize default blacklist
  const result = await chrome.storage.local.get([
    'highlightBlacklist',
    'highlightSelectorBlacklist',
    'reviewInterval',
    'reviewEnabled',
  ]);
  if (!result.highlightBlacklist) {
    await chrome.storage.local.set({
      highlightBlacklist: ['https://day30en.xingsuancn.com/'],
    });
  }
  if (!result.highlightSelectorBlacklist) {
    await chrome.storage.local.set({
      highlightSelectorBlacklist: ['.immersive-translate-target-inner'],
    });
  }

  // Initialize review settings
  if (result.reviewInterval === undefined) {
    await chrome.storage.local.set({
      reviewInterval: DEFAULT_REVIEW_INTERVAL,
    });
  }
  if (result.reviewEnabled === undefined) {
    await chrome.storage.local.set({
      reviewEnabled: false, // Disabled by default
    });
  }

  // Initialize vocabulary sync
  syncVocabularyWords();
});

// Set up periodic sync when extension starts
chrome.runtime.onStartup.addListener(() => {
  setupPeriodicSync();
  setupReviewSystem();
});

// Also setup on install
chrome.runtime.onInstalled.addListener(() => {
  setupPeriodicSync();
  setupReviewSystem();
});

// Handle context menu click
chrome.contextMenus.onClicked.addListener(async (info, _tab) => {
  console.log('Context menu clicked:', info.menuItemId, info.selectionText);

  if (info.menuItemId === 'addToVocabulary' && info.selectionText) {
    const word = info.selectionText.trim();
    console.log('Processing word:', word);

    // Validate word (only allow single word or simple phrase)
    if (word.split(/\s+/).length > 3) {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icon-48.png',
        title: '30Day English',
        message: '请选择一个单词或短语（不超过3个单词）',
      });
      return;
    }

    try {
      await addWordToVocabulary(word);
    } catch (error) {
      console.error('Error in context menu handler:', error);
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icon-48.png',
        title: '❌ 操作失败',
        message: error instanceof Error ? error.message : '未知错误',
        priority: 2,
      });
    }
  }
});

// Get stored access token
async function getAccessToken(): Promise<string | undefined> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.ACCESS_TOKEN);
  return result[STORAGE_KEYS.ACCESS_TOKEN];
}

// Get or generate device ID
async function getDeviceId(): Promise<string> {
  let result = await chrome.storage.local.get(STORAGE_KEYS.DEVICE_ID);
  let deviceId = result[STORAGE_KEYS.DEVICE_ID];

  if (!deviceId) {
    deviceId = `chrome-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    await chrome.storage.local.set({ [STORAGE_KEYS.DEVICE_ID]: deviceId });
  }

  return deviceId;
}

// Add word to vocabulary
async function addWordToVocabulary(word: string) {
  try {
    const accessToken = await getAccessToken();

    if (!accessToken) {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icon-48.png',
        title: '⚠️ 未登录',
        message: '请先登录后再添加单词',
        priority: 1,
      });
      return;
    }

    // Call API to add word
    const response = await fetch(`${API_BASE_URL}/api/dashboard/vocabulary/add-word`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ word }),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      // Show success notification
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icon-48.png',
        title: '✅ 添加成功',
        message: `"${word}" 已添加到词汇本`,
        priority: 2,
      });

      // Immediately trigger sync to update highlighting
      syncVocabularyWords().then(() => {
        console.log('30Day English: Sync completed after adding word');
      });

      // Also schedule a delayed sync as backup to ensure server has processed the word
      setTimeout(() => {
        console.log('30Day English: Running backup sync after adding word');
        syncVocabularyWords();
      }, 2000);

      // Inject success toast on the page
      try {
        const tabs = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (tabs && tabs[0] && tabs[0].id) {
          await chrome.scripting.executeScript({
            target: { tabId: tabs[0].id },
            func: (word: string) => {
              const toast = document.createElement('div');
              toast.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 16px 24px;
            border-radius: 12px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 14px;
            z-index: 999999;
            animation: slideIn 0.3s ease-out, fadeOut 0.3s ease-in 2.7s;
            display: flex;
            align-items: center;
            gap: 10px;
          `;
              toast.innerHTML = `
            <span style="font-size: 20px;">✅</span>
            <div>
              <div style="font-weight: 600; margin-bottom: 2px;">添加成功</div>
              <div style="font-size: 12px; opacity: 0.9;">"${word}" 已加入词汇本</div>
            </div>
          `;

              const style = document.createElement('style');
              style.textContent = `
            @keyframes slideIn {
              from { transform: translateX(400px); opacity: 0; }
              to { transform: translateX(0); opacity: 1; }
            }
            @keyframes fadeOut {
              to { opacity: 0; transform: translateX(400px); }
            }
          `;
              document.head.appendChild(style);
              document.body.appendChild(toast);

              setTimeout(() => toast.remove(), 3000);
            },
            args: [word],
          });
        }
      } catch (err) {
        console.log('Could not inject toast:', err);
      }
    } else {
      throw new Error(data.message || '添加失败');
    }
  } catch (error) {
    console.error('Add word error:', error);
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icon-48.png',
      title: '❌ 添加失败',
      message: error instanceof Error ? error.message : '请稍后重试',
      priority: 2,
    });
  }
}

// Handle messages from popup
chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  // Ensure we have a valid request
  if (!request || !request.action) {
    console.warn('Invalid message received:', request);
    sendResponse({ success: false, message: 'Invalid request' });
    return false;
  }

  console.log('30Day English: Message received:', request.action);

  if (request.action === 'login') {
    handleLogin()
      .then(sendResponse)
      .catch((error) => {
        console.error('Login handler error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else if (request.action === 'logout') {
    handleLogout()
      .then(sendResponse)
      .catch((error) => {
        console.error('Logout handler error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else if (request.action === 'checkLoginStatus') {
    checkLoginStatus()
      .then(sendResponse)
      .catch((error) => {
        console.error('Check login status error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else if (request.action === 'fetchVocabularyWords') {
    fetchVocabularyWords()
      .then(words => {
        sendResponse({ words });
      })
      .catch(error => {
        console.error('Fetch vocabulary words error:', error);
        sendResponse({ words: [] });
      });
    return true;
  } else if (request.action === 'syncVocabularyWords') {
    syncVocabularyWords()
      .then(sendResponse)
      .catch(error => {
        console.error('Sync vocabulary words error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else if (request.action === 'deleteVocabularyWords') {
    deleteVocabularyWords(request.words)
      .then(sendResponse)
      .catch(error => {
        console.error('Delete vocabulary words error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else if (request.action === 'rateWord') {
    rateWord(request.word, request.quality, request.timeSpentSeconds)
      .then(sendResponse)
      .catch(error => {
        console.error('Rate word error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else if (request.action === 'getNextReviewWord') {
    getNextReviewWord()
      .then(sendResponse)
      .catch(error => {
        console.error('Get next review word error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else if (request.action === 'updateReviewSettings') {
    updateReviewSettings(request.interval, request.enabled)
      .then(sendResponse)
      .catch(error => {
        console.error('Update review settings error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else if (request.action === 'refreshReviewQueue') {
    refreshReviewQueue()
      .then(sendResponse)
      .catch(error => {
        console.error('Refresh review queue error:', error);
        sendResponse({ success: false, message: error.message });
      });
    return true;
  } else {
    console.warn('Unknown action:', request.action);
    sendResponse({ success: false, message: 'Unknown action' });
    return false;
  }
});

// Handle login
async function handleLogin() {
  try {
    // Step 1: Initialize login and get state
    const initResponse = await fetch(`${API_BASE_URL}/api/auth/extension/init`);
    const initData = await initResponse.json();

    if (!initData.success || !initData.loginUrl || !initData.state) {
      throw new Error('Failed to initialize login');
    }

    const { loginUrl, state, expiresIn } = initData;
    await getDeviceId(); // Initialize device ID

    // Step 2: Open login page in new tab
    const tab = await chrome.tabs.create({ url: loginUrl });

    // Step 3: Poll for login completion
    const maxAttempts = Math.floor(expiresIn / 3); // Check every 3 seconds
    let attempts = 0;

    while (attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 3000)); // Wait 3 seconds
      attempts++;

      try {
        const checkResponse = await fetch(`${API_BASE_URL}/api/auth/extension/init`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state }),
        });

        const checkData = await checkResponse.json();

        if (checkData.success && checkData.token) {
          // Login successful
          await chrome.storage.local.set({
            [STORAGE_KEYS.ACCESS_TOKEN]: checkData.token,
          });

          // Close the login tab
          try {
            await chrome.tabs.remove(tab.id!);
          } catch (e) {
            // Tab might already be closed
          }

          // Sync vocabulary after successful login
          setTimeout(() => {
            syncVocabularyWords();
          }, 1000);

          // Refresh review queue after login
          setTimeout(() => {
            refreshReviewQueue();
          }, 1500);

          return {
            success: true,
            message: '登录成功！',
            email: checkData.email,
          };
        }
      } catch (error) {
        if (error instanceof Error && error.message && error.message.includes('404')) {
          return {
            success: false,
            message: '登录会话已过期，请重试',
          };
        }
      }
    }

    return {
      success: false,
      message: '登录超时，请重试',
    };
  } catch (error) {
    console.error('Login error:', error);
    return {
      success: false,
      message: `登录失败: ${error instanceof Error ? error.message : '未知错误'}`,
    };
  }
}

// Handle logout
async function handleLogout() {
  await chrome.storage.local.remove(STORAGE_KEYS.ACCESS_TOKEN);
  return { success: true, message: '已退出登录' };
}

// Check login status
async function checkLoginStatus() {
  const accessToken = await getAccessToken();
  return {
    loggedIn: !!accessToken,
    token: accessToken,
  };
}

// Vocabulary Highlight Features
async function fetchVocabularyWords() {
  try {
    const accessToken = await getAccessToken();

    if (!accessToken) {
      console.log('No access token, cannot fetch vocabulary words');
      return [];
    }

    const response = await fetch(`${API_BASE_URL}/api/dashboard/vocabulary`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      console.error('Failed to fetch vocabulary words:', response.status);
      return [];
    }

    const data = await response.json();

    if (data.success && Array.isArray(data.data)) {
      return data.data;
    }

    return [];
  } catch (error) {
    console.error('Fetch vocabulary words error:', error);
    return [];
  }
}

async function syncVocabularyWords() {
  try {
    console.log('30Day English: Syncing vocabulary words...');

    const words = await fetchVocabularyWords();
    console.log('30Day English: Fetched words:', words);

    if (words.length > 0) {
      await chrome.storage.local.set({
        [STORAGE_KEYS.VOCABULARY_WORDS_CACHE]: words,
        [STORAGE_KEYS.CACHE_TIMESTAMP]: Date.now(),
      });

      console.log(`30Day English: Cached ${words.length} vocabulary words`);

      const tabs = await chrome.tabs.query({});
      console.log(`30Day English: Notifying ${tabs.length} tabs`);

      let notifiedCount = 0;
      for (const tab of tabs) {
        try {
          if (tab.id) {
            await chrome.tabs.sendMessage(tab.id, {
              action: 'updateHighlight',
              words: words,
            });
            notifiedCount++;
            console.log(`30Day English: Notified tab ${tab.id}`);
          }
        } catch (err) {
          console.log(`30Day English: Could not notify tab ${tab.id}:`, err);
        }
      }

      console.log(`30Day English: Successfully notified ${notifiedCount} tabs`);
      return { success: true, count: words.length };
    } else {
      console.log('30Day English: No vocabulary words to cache');
      return { success: true, count: 0 };
    }
  } catch (error) {
    console.error('30Day English: Sync vocabulary words error:', error);
    return { success: false, error: error instanceof Error ? error.message : '未知错误' };
  }
}

async function deleteVocabularyWords(words: string[]) {
  try {
    if (!Array.isArray(words) || words.length === 0) {
      return { success: false, message: '请提供要删除的单词' };
    }

    const accessToken = await getAccessToken();

    if (!accessToken) {
      await deleteWordsFromCache(words);
      return { success: true, count: words.length, message: '已从本地删除' };
    }

    console.log('30Day English: Deleting words:', words);

    let apiSuccess = false;
    let apiMessage = '';

    try {
      const response = await fetch(`${API_BASE_URL}/api/dashboard/vocabulary/delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ words }),
      });

      if (response.ok) {
        const data = await response.json();
        apiSuccess = data.success;
        apiMessage = data.message || '';
      } else {
        const errorData = await response.json().catch(() => ({}));
        apiMessage = errorData.message || `API 调用失败 (${response.status})`;
      }
    } catch (error) {
      console.error('30Day English: API delete error:', error);
      apiMessage = error instanceof Error ? error.message : '网络错误';
    }

    await deleteWordsFromCache(words);

    if (apiSuccess) {
      console.log(`30Day English: Successfully deleted ${words.length} words from server and cache`);
      return { success: true, count: words.length };
    } else {
      console.log(`30Day English: API delete failed but removed from cache: ${apiMessage}`);
      return {
        success: true,
        count: words.length,
        message: `已从本地删除（服务器同步失败：${apiMessage}）`,
      };
    }
  } catch (error) {
    console.error('30Day English: Delete vocabulary words error:', error);
    try {
      await deleteWordsFromCache(words);
      return { success: true, count: words.length, message: '已从本地删除' };
    } catch (cacheError) {
      console.error('30Day English: Cache delete error:', cacheError);
      return { success: false, message: error instanceof Error ? error.message : '删除失败' };
    }
  }
}

async function deleteWordsFromCache(wordsToDelete: string[]) {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.VOCABULARY_WORDS_CACHE]);
    const cachedWords = result[STORAGE_KEYS.VOCABULARY_WORDS_CACHE] || [];

    const wordsLowerSet = new Set(wordsToDelete.map(w => w.toLowerCase()));
    const filteredWords = cachedWords.filter((word: any) => !wordsLowerSet.has(word.word.toLowerCase()));

    await chrome.storage.local.set({
      [STORAGE_KEYS.VOCABULARY_WORDS_CACHE]: filteredWords,
    });

    console.log(`30Day English: Removed ${wordsToDelete.length} words from cache`);
  } catch (error) {
    console.error('30Day English: Error deleting from cache:', error);
    throw error;
  }
}

function setupPeriodicSync() {
  chrome.alarms.create('syncVocabulary', {
    periodInMinutes: 60,
  });
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'syncVocabulary') {
    console.log('Periodic vocabulary sync triggered');
    syncVocabularyWords();
  } else if (alarm.name === 'wordReview') {
    console.log('Word review alarm triggered');
    showNextReviewWord();
  }
});

// Word Review System
async function fetchReviewPlan() {
  try {
    const accessToken = await getAccessToken();

    if (!accessToken) {
      console.log('No access token, cannot fetch review plan');
      return null;
    }

    const response = await fetch(`${API_BASE_URL}/api/dashboard/vocabulary/review-plan`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      console.error('Failed to fetch review plan:', response.status);
      return null;
    }

    const data = await response.json();

    if (data.success && data.data) {
      return data.data;
    }

    return null;
  } catch (error) {
    console.error('Fetch review plan error:', error);
    return null;
  }
}

async function rateWord(word: string, quality: number, timeSpentSeconds: number) {
  try {
    const accessToken = await getAccessToken();

    if (!accessToken) {
      return { success: false, message: '未登录' };
    }

    const response = await fetch(`${API_BASE_URL}/api/dashboard/vocabulary/rate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ word, quality, timeSpentSeconds }),
    });

    const data = await response.json();

    if (response.ok && data.success) {
      return { success: true };
    } else {
      return { success: false, message: data.message || '评分失败' };
    }
  } catch (error) {
    console.error('Rate word error:', error);
    return { success: false, message: error instanceof Error ? error.message : '网络错误' };
  }
}

async function refreshReviewQueue() {
  try {
    console.log('30Day English: Refreshing review queue...');

    const reviewPlan = await fetchReviewPlan();

    if (!reviewPlan) {
      console.log('30Day English: No review plan available');
      return { success: false, message: '无法获取复习计划' };
    }

    const reviewQueue: any[] = [];
    if (reviewPlan.batches && Array.isArray(reviewPlan.batches)) {
      reviewPlan.batches.forEach((batch: any) => {
        if (batch.words && Array.isArray(batch.words)) {
          reviewQueue.push(...batch.words);
        }
      });
    }

    await chrome.storage.local.set({
      [STORAGE_KEYS.REVIEW_QUEUE]: reviewQueue,
    });

    console.log(`30Day English: Loaded ${reviewQueue.length} words into review queue`);
    return { success: true, count: reviewQueue.length };
  } catch (error) {
    console.error('30Day English: Refresh review queue error:', error);
    return { success: false, message: error instanceof Error ? error.message : '未知错误' };
  }
}

async function getNextReviewWord() {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.REVIEW_QUEUE]);
    const queue = result[STORAGE_KEYS.REVIEW_QUEUE] || [];

    if (queue.length === 0) {
      await refreshReviewQueue();
      const newResult = await chrome.storage.local.get([STORAGE_KEYS.REVIEW_QUEUE]);
      const newQueue = newResult[STORAGE_KEYS.REVIEW_QUEUE] || [];

      if (newQueue.length === 0) {
        return { success: false, message: '没有需要复习的单词' };
      }

      const word = newQueue[0];
      const remainingQueue = newQueue.slice(1);

      await chrome.storage.local.set({
        [STORAGE_KEYS.REVIEW_QUEUE]: remainingQueue,
        [STORAGE_KEYS.CURRENT_REVIEW_WORD]: word,
      });

      return { success: true, word };
    }

    const word = queue[0];
    const remainingQueue = queue.slice(1);

    await chrome.storage.local.set({
      [STORAGE_KEYS.REVIEW_QUEUE]: remainingQueue,
      [STORAGE_KEYS.CURRENT_REVIEW_WORD]: word,
    });

    return { success: true, word };
  } catch (error) {
    console.error('30Day English: Get next review word error:', error);
    return { success: false, message: error instanceof Error ? error.message : '未知错误' };
  }
}

async function setupReviewSystem() {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.REVIEW_ENABLED, STORAGE_KEYS.REVIEW_INTERVAL]);

    const enabled = result[STORAGE_KEYS.REVIEW_ENABLED];
    const interval = result[STORAGE_KEYS.REVIEW_INTERVAL] || DEFAULT_REVIEW_INTERVAL;

    if (enabled) {
      chrome.alarms.create('wordReview', {
        periodInMinutes: interval,
      });
      console.log(`30Day English: Review system enabled with ${interval} minute interval`);
    } else {
      chrome.alarms.clear('wordReview');
      console.log('30Day English: Review system disabled');
    }
  } catch (error) {
    console.error('30Day English: Setup review system error:', error);
  }
}

async function showNextReviewWord() {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.REVIEW_ENABLED]);
    if (!result[STORAGE_KEYS.REVIEW_ENABLED]) {
      console.log('30Day English: Review system is disabled');
      return;
    }

    const wordResult = await getNextReviewWord();

    if (!wordResult.success) {
      console.log('30Day English: No word to review');
      return;
    }

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tabs || tabs.length === 0) {
      console.log('30Day English: No active tab found');
      return;
    }

    try {
      if (tabs[0].id) {
        await chrome.tabs.sendMessage(tabs[0].id, {
          action: 'showReviewCard',
          word: wordResult.word,
        });
      }
    } catch (error) {
      console.log('30Day English: Could not inject review card:', error);
    }
  } catch (error) {
    console.error('30Day English: Show next review word error:', error);
  }
}

async function updateReviewSettings(interval: number, enabled: boolean) {
  try {
    const updates: Record<string, any> = {};

    if (interval !== undefined) {
      updates[STORAGE_KEYS.REVIEW_INTERVAL] = interval;
    }

    if (enabled !== undefined) {
      updates[STORAGE_KEYS.REVIEW_ENABLED] = enabled;
    }

    await chrome.storage.local.set(updates);

    await setupReviewSystem();

    return { success: true };
  } catch (error) {
    console.error('30Day English: Update review settings error:', error);
    return { success: false, message: error instanceof Error ? error.message : '未知错误' };
  }
}
