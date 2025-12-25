import { useEffect, useState } from 'react';
import './Popup.css';

interface SyncStatus {
  timestamp?: number;
  count?: number;
}

const Popup = () => {
  const [isLoading, setIsLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [highlightEnabled, setHighlightEnabled] = useState(true);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({});
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' }>({
    text: '',
    type: 'info',
  });
  const [isLoginLoading, setIsLoginLoading] = useState(false);
  const [isSyncLoading, setIsSyncLoading] = useState(false);

  useEffect(() => {
    init();
  }, []);

  const init = async () => {
    await checkLoginStatus();
    await loadHighlightSetting();
    await loadSyncStatus();
    setIsLoading(false);
  };

  const checkLoginStatus = async () => {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'checkLoginStatus' });
      setIsLoggedIn(response.loggedIn);

      if (response.loggedIn && response.token) {
        try {
          const payload = JSON.parse(atob(response.token.split('.')[1]));
          if (payload.email) {
            setUserEmail(payload.email);
          }
        } catch (e) {
          // Failed to decode token
        }
      }
    } catch (error) {
      console.error('Check login status error:', error);
      setIsLoggedIn(false);
    }
  };

  const loadHighlightSetting = async () => {
    try {
      const result = await chrome.storage.local.get('highlightEnabled');
      const enabled = result.highlightEnabled !== false;
      setHighlightEnabled(enabled);
    } catch (error) {
      console.error('Load highlight setting error:', error);
    }
  };

  const loadSyncStatus = async () => {
    try {
      const result = await chrome.storage.local.get(['vocabularyCacheTimestamp', 'vocabularyWordsCache']);

      if (result.vocabularyCacheTimestamp && result.vocabularyWordsCache) {
        setSyncStatus({
          timestamp: result.vocabularyCacheTimestamp,
          count: result.vocabularyWordsCache.length,
        });
      }
    } catch (error) {
      console.error('Load sync status error:', error);
    }
  };

  const showMessage = (text: string, type: 'success' | 'error' | 'info' = 'info') => {
    setMessage({ text, type });
    setTimeout(() => {
      setMessage({ text: '', type: 'info' });
    }, 3000);
  };

  const handleLogin = async () => {
    setIsLoginLoading(true);
    try {
      const response = await chrome.runtime.sendMessage({ action: 'login' });

      if (response.success) {
        showMessage('登录成功！', 'success');
        await checkLoginStatus();
      } else {
        showMessage(response.message || '登录失败', 'error');
      }
    } catch (error) {
      console.error('Login error:', error);
      showMessage('登录失败: ' + (error instanceof Error ? error.message : '未知错误'), 'error');
    } finally {
      setIsLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'logout' });

      if (response.success) {
        showMessage('已退出登录', 'success');
        setIsLoggedIn(false);
        setUserEmail('');
      }
    } catch (error) {
      console.error('Logout error:', error);
      showMessage('退出失败', 'error');
    }
  };

  const handleSync = async () => {
    setIsSyncLoading(true);
    try {
      const response = await chrome.runtime.sendMessage({ action: 'syncVocabularyWords' });

      if (response.success) {
        showMessage(`同步成功！共 ${response.count} 个单词`, 'success');
        await loadSyncStatus();
      } else {
        showMessage('同步失败', 'error');
      }
    } catch (error) {
      console.error('Sync error:', error);
      showMessage('同步失败: ' + (error instanceof Error ? error.message : '未知错误'), 'error');
    } finally {
      setIsSyncLoading(false);
    }
  };

  const handleToggleHighlight = async (enabled: boolean) => {
    setHighlightEnabled(enabled);

    try {
      await chrome.storage.local.set({ highlightEnabled: enabled });

      const tabs = await chrome.tabs.query({});
      tabs.forEach(tab => {
        if (tab.id) {
          chrome.tabs
            .sendMessage(tab.id, {
              action: 'toggleHighlight',
              enabled: enabled,
            })
            .catch(() => {
              // Ignore errors for tabs without content script
            });
        }
      });

      showMessage(enabled ? '已开启高亮' : '已关闭高亮', 'success');
    } catch (error) {
      console.error('Toggle highlight error:', error);
      showMessage('操作失败', 'error');
    }
  };

  const openOptions = () => {
    chrome.runtime.openOptionsPage();
  };

  const getSyncStatusText = () => {
    if (!syncStatus.timestamp || !syncStatus.count) {
      return '尚未同步';
    }

    const date = new Date(syncStatus.timestamp);
    const now = new Date();
    const timeDiff = now.getTime() - date.getTime();
    const minutes = Math.floor(timeDiff / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    let timeStr;
    if (days > 0) {
      timeStr = `${days} 天前`;
    } else if (hours > 0) {
      timeStr = `${hours} 小时前`;
    } else if (minutes > 0) {
      timeStr = `${minutes} 分钟前`;
    } else {
      timeStr = '刚刚';
    }

    return `上次同步: ${timeStr} (${syncStatus.count} 个单词)`;
  };

  if (isLoading) {
    return (
      <div className="popup-container">
        <div className="header">
          <h1>30Day English</h1>
          <p>词汇助手</p>
        </div>
        <div className="container">
          <div className="loading">
            <div className="spinner"></div>
            <p>加载中...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="popup-container">
      <div className="header">
        <h1>30Day English</h1>
        <p>词汇助手</p>
      </div>

      <div className="container">
        {!isLoggedIn ? (
          <div>
            <div className="status">
              <div className="status-icon">🔒</div>
              <div className="status-text">未登录</div>
            </div>
            <button onClick={handleLogin} disabled={isLoginLoading} className="btn-login">
              {isLoginLoading ? '登录中...' : '登录同步'}
            </button>
            <div className="instructions">
              登录后，选中网页上的单词，
              <br />
              右键选择"添加到 30Day English 词汇本"
            </div>
          </div>
        ) : (
          <div>
            <div className="status">
              <div className="status-icon">✅</div>
              <div className="status-text">已登录</div>
              {userEmail && <div className="user-info">{userEmail}</div>}
            </div>

            <div className="toggle-container">
              <span>页面高亮</span>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={highlightEnabled}
                  onChange={e => handleToggleHighlight(e.target.checked)}
                />
                <span className="toggle-slider"></span>
              </label>
            </div>

            <div className="feature-buttons">
              <button onClick={handleSync} disabled={isSyncLoading} className="btn-feature">
                {isSyncLoading ? '同步中...' : '🔄 同步词汇'}
              </button>
            </div>

            <div className="sync-status">{getSyncStatusText()}</div>

            <div className="feature-buttons">
              <button onClick={openOptions} className="btn-feature">
                ⚙️ 黑名单设置
              </button>
            </div>

            <button onClick={handleLogout} className="btn-logout">
              退出登录
            </button>
            <div className="instructions">
              选中网页上的单词，
              <br />
              右键选择"添加到 30Day English 词汇本"
              <br />
              已学词汇会在页面上自动高亮
            </div>
          </div>
        )}

        {message.text && (
          <div className={`message ${message.type}`}>
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
};

export default Popup;
