import { defineMessages } from 'react-intl';

export default defineMessages({
  title: {
    id: 'cboard.components.PhraseShare.title',
    defaultMessage: '分享或复制这句话'
  },
  close: {
    id: 'cboard.components.PhraseShare.close',
    defaultMessage: '关闭'
  },
  copyLink: {
    id: 'cboard.components.PhraseShare.copyPhrase',
    defaultMessage: '复制这句话'
  },
  systemShare: {
    id: 'cboard.components.PhraseShare.systemShare',
    defaultMessage: '打开系统分享'
  },
  shareFailed: {
    id: 'cboard.components.PhraseShare.shareFailed',
    defaultMessage:
      '暂时无法自动分享或复制，可点「给TA看」直接展示屏幕，或手动选中复制。'
  }
});
