import { useEffect, useState } from 'react';
import './Options.css';

const Options = () => {
  const [urlBlacklist, setUrlBlacklist] = useState<string[]>([]);
  const [selectorBlacklist, setSelectorBlacklist] = useState<string[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [selectorInput, setSelectorInput] = useState('');
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState<'success' | 'error'>('success');

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    const result = await chrome.storage.local.get(['highlightBlacklist', 'highlightSelectorBlacklist']);
    setUrlBlacklist(result.highlightBlacklist || []);
    setSelectorBlacklist(result.highlightSelectorBlacklist || []);
  };

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMessage(text);
    setMessageType(type);
    setTimeout(() => setMessage(''), 3000);
  };

  const addUrl = async () => {
    if (!urlInput.trim()) {
      showMessage('请输入网站 URL', 'error');
      return;
    }

    try {
      new URL(urlInput);
      const updated = [...urlBlacklist, urlInput.trim()];
      await chrome.storage.local.set({ highlightBlacklist: updated });
      setUrlBlacklist(updated);
      setUrlInput('');
      showMessage('添加成功', 'success');
      notifyTabs('updateBlacklist', { blacklist: updated });
    } catch (e) {
      showMessage('URL 格式无效', 'error');
    }
  };

  const removeUrl = async (url: string) => {
    const updated = urlBlacklist.filter(u => u !== url);
    await chrome.storage.local.set({ highlightBlacklist: updated });
    setUrlBlacklist(updated);
    showMessage('删除成功', 'success');
    notifyTabs('updateBlacklist', { blacklist: updated });
  };

  const addSelector = async () => {
    if (!selectorInput.trim()) {
      showMessage('请输入 CSS 选择器', 'error');
      return;
    }

    const updated = [...selectorBlacklist, selectorInput.trim()];
    await chrome.storage.local.set({ highlightSelectorBlacklist: updated });
    setSelectorBlacklist(updated);
    setSelectorInput('');
    showMessage('添加成功', 'success');
    notifyTabs('updateSelectorBlacklist', { selectorBlacklist: updated });
  };

  const removeSelector = async (selector: string) => {
    const updated = selectorBlacklist.filter(s => s !== selector);
    await chrome.storage.local.set({ highlightSelectorBlacklist: updated });
    setSelectorBlacklist(updated);
    showMessage('删除成功', 'success');
    notifyTabs('updateSelectorBlacklist', { selectorBlacklist: updated });
  };

  const notifyTabs = async (action: string, data: any) => {
    const tabs = await chrome.tabs.query({});
    tabs.forEach(tab => {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { action, ...data }).catch(() => {});
      }
    });
  };

  return (
    <div className="options-container">
      <div className="header">
        <h1>30Day English - 设置</h1>
        <p>配置高亮黑名单</p>
      </div>

      <div className="content">
        {message && (
          <div className={`message ${messageType}`}>{message}</div>
        )}

        <section className="section">
          <div className="section-header">
            <h2>🚫 网址黑名单</h2>
            <span className="count">({urlBlacklist.length})</span>
          </div>
          <p className="section-desc">在以下网站中不会高亮词汇</p>

          <div className="input-group">
            <input
              type="text"
              value={urlInput}
              onChange={e => setUrlInput(e.target.value)}
              placeholder="输入网站 URL (例如: https://example.com/)"
              onKeyPress={e => e.key === 'Enter' && addUrl()}
            />
            <button onClick={addUrl} className="btn-add">添加</button>
          </div>

          <div className="list">
            {urlBlacklist.length === 0 ? (
              <div className="empty">暂无黑名单网站</div>
            ) : (
              urlBlacklist.map(url => (
                <div key={url} className="list-item">
                  <span>{url}</span>
                  <button onClick={() => removeUrl(url)} className="btn-remove">删除</button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="section">
          <div className="section-header">
            <h2>🎯 CSS 选择器黑名单</h2>
            <span className="count">({selectorBlacklist.length})</span>
          </div>
          <p className="section-desc">匹配以下选择器的元素不会被高亮</p>

          <div className="input-group">
            <input
              type="text"
              value={selectorInput}
              onChange={e => setSelectorInput(e.target.value)}
              placeholder="输入 CSS 选择器 (例如: .class-name)"
              onKeyPress={e => e.key === 'Enter' && addSelector()}
            />
            <button onClick={addSelector} className="btn-add">添加</button>
          </div>

          <div className="list">
            {selectorBlacklist.length === 0 ? (
              <div className="empty">暂无选择器黑名单</div>
            ) : (
              selectorBlacklist.map(selector => (
                <div key={selector} className="list-item">
                  <code>{selector}</code>
                  <button onClick={() => removeSelector(selector)} className="btn-remove">删除</button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default Options;
