import React from 'react';
import PropTypes from 'prop-types';
import Paper from '@material-ui/core/Paper';
import FullScreenDialog from '../../UI/FullScreenDialog';
import './Help.css';

export default function Help({ history }) {
  return (
    <FullScreenDialog open title="图语家使用帮助" onClose={history.goBack}>
      <Paper aria-label="user-help" className="Help">
        <h2>👆 选图表达</h2>
        <p>点图卡，把想说的话放进上方的句子栏。比如先点「我」，再点「喝水」。点播报键读出整句，点停止键随时停下。</p>
        <h2>↔ 调整句子</h2>
        <p>点句子里的图卡，选左移、右移或删除。方向键调序，Delete 删除，Esc 收起操作栏。</p>
        <h2>🔎 给对方看</h2>
        <p>全屏时左右方向键翻图，空格朗读。听不到声音时，让对方看图和文字，给对方时间确认。</p>
        <h2>🖼 家属编辑</h2>
        <p>从设置进入图板编辑。搜图先查本机图库，勾选联网搜图才会发送搜索词。开启固定网格后，空位也会保留。</p>
        <h2>🖨 离线使用与备份</h2>
        <p>断网时使用已保存的图卡和可用的本机语音。打印时可在浏览器选择另存为 PDF。换设备前请先导出备份，妥善保管含私人照片的文件。</p>
      </Paper>
    </FullScreenDialog>
  );
}

Help.propTypes = { history: PropTypes.object.isRequired };
