/**
 * 离线检测 Hook
 * 监测网络状态并自动切换到离线模式
 */

import { useState, useEffect, useCallback } from 'react';

export const useOfflineDetection = () => {
    const [isOnline, setIsOnline] = useState(
        typeof navigator !== 'undefined' ? navigator.onLine : true
    );
    const [wasOffline, setWasOffline] = useState(false);

    useEffect(() => {
        const handleOnline = () => {
            setIsOnline(true);
            if (wasOffline) {
                console.log('网络已恢复');
            }
        };

        const handleOffline = () => {
            setIsOnline(false);
            setWasOffline(true);
            console.log('已切换到离线模式');
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, [wasOffline]);

    return { isOnline, wasOffline };
};

/**
 * 离线存储 Hook
 * 使用 IndexedDB 缓存数据
 */
export const useOfflineStorage = (dbName = 'aac-cache') => {
    const [db, setDb] = useState(null);

    useEffect(() => {
        const request = indexedDB.open(dbName, 1);

        request.onupgradeneeded = (event) => {
            const database = event.target.result;
            if (!database.objectStoreNames.contains('cache')) {
                database.createObjectStore('cache', { keyPath: 'key' });
            }
        };

        request.onsuccess = (event) => {
            setDb(event.target.result);
        };

        request.onerror = (event) => {
            console.error('IndexedDB error:', event.target.error);
        };
    }, [dbName]);

    const saveData = useCallback(async (key, value) => {
        if (!db) return false;

        return new Promise((resolve) => {
            const transaction = db.transaction(['cache'], 'readwrite');
            const store = transaction.objectStore('cache');
            const request = store.put({ key, value, timestamp: Date.now() });

            request.onsuccess = () => resolve(true);
            request.onerror = () => resolve(false);
        });
    }, [db]);

    const loadData = useCallback(async (key) => {
        if (!db) return null;

        return new Promise((resolve) => {
            const transaction = db.transaction(['cache'], 'readonly');
            const store = transaction.objectStore('cache');
            const request = store.get(key);

            request.onsuccess = () => resolve(request.result?.value || null);
            request.onerror = () => resolve(null);
        });
    }, [db]);

    return { saveData, loadData, isReady: !!db };
};

export default { useOfflineDetection, useOfflineStorage };
