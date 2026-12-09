/**
 * 无障碍辅助 Hook
 * 提供屏幕阅读器友好的功能
 */

import { useCallback, useRef, useEffect } from 'react';

/**
 * 发送无障碍公告
 */
export const useAccessibilityAnnounce = () => {
    const announcerRef = useRef(null);

    useEffect(() => {
        // 创建隐藏的 live region
        const announcer = document.createElement('div');
        announcer.setAttribute('aria-live', 'polite');
        announcer.setAttribute('aria-atomic', 'true');
        announcer.style.cssText = `
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    `;
        document.body.appendChild(announcer);
        announcerRef.current = announcer;

        return () => {
            if (announcerRef.current) {
                document.body.removeChild(announcerRef.current);
            }
        };
    }, []);

    const announce = useCallback((message, priority = 'polite') => {
        if (announcerRef.current) {
            announcerRef.current.setAttribute('aria-live', priority);
            announcerRef.current.textContent = '';
            // 延迟以触发屏幕阅读器
            setTimeout(() => {
                announcerRef.current.textContent = message;
            }, 100);
        }
    }, []);

    return announce;
};

/**
 * 键盘导航 Hook
 */
export const useKeyboardNavigation = (itemCount, onSelect) => {
    const focusIndexRef = useRef(0);

    const handleKeyDown = useCallback((event) => {
        switch (event.key) {
            case 'ArrowDown':
            case 'ArrowRight':
                event.preventDefault();
                focusIndexRef.current = (focusIndexRef.current + 1) % itemCount;
                break;
            case 'ArrowUp':
            case 'ArrowLeft':
                event.preventDefault();
                focusIndexRef.current = (focusIndexRef.current - 1 + itemCount) % itemCount;
                break;
            case 'Enter':
            case ' ':
                event.preventDefault();
                onSelect?.(focusIndexRef.current);
                break;
            case 'Home':
                event.preventDefault();
                focusIndexRef.current = 0;
                break;
            case 'End':
                event.preventDefault();
                focusIndexRef.current = itemCount - 1;
                break;
            default:
                return;
        }

        return focusIndexRef.current;
    }, [itemCount, onSelect]);

    return { handleKeyDown, focusIndex: focusIndexRef.current };
};

/**
 * 焦点管理 Hook
 */
export const useFocusTrap = (containerRef, active = true) => {
    useEffect(() => {
        if (!active || !containerRef.current) return;

        const container = containerRef.current;
        const focusableElements = container.querySelectorAll(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );

        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        const handleTabKey = (event) => {
            if (event.key !== 'Tab') return;

            if (event.shiftKey) {
                if (document.activeElement === firstElement) {
                    event.preventDefault();
                    lastElement.focus();
                }
            } else {
                if (document.activeElement === lastElement) {
                    event.preventDefault();
                    firstElement.focus();
                }
            }
        };

        container.addEventListener('keydown', handleTabKey);
        firstElement.focus();

        return () => {
            container.removeEventListener('keydown', handleTabKey);
        };
    }, [containerRef, active]);
};

export default {
    useAccessibilityAnnounce,
    useKeyboardNavigation,
    useFocusTrap,
};
