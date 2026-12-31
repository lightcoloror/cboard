import React, { useEffect, useMemo, useRef, useState } from 'react';
import { equals } from 'ramda';
import Button from '@material-ui/core/Button';
import ArrowBackIcon from '@material-ui/icons/ArrowBack';
import HomeIcon from '@material-ui/icons/Home';
import FolderOpenIcon from '@material-ui/icons/FolderOpen';
import { OutputContainer as Output } from '../Board/Output/Output.container';
import {
  createDisplayOrderingSnapshot,
  shouldRefreshDisplayOrdering,
  sortPictogramsForDisplay
} from '../../common/communicationSupport/pictogramOrdering';
import { getClarificationSupplementTiles } from '../../common/communicationSupport/clarificationFollowups';

const EMPTY_OBJECT = Object.freeze({});

export default function CareExpressionBoard({
  boards,
  activeBoardId,
  output,
  onApplyOutput,
  onCancelSpeech = () => {},
  onJumpBoard,
  preferences = EMPTY_OBJECT,
  pictogramOrdering = EMPTY_OBJECT,
  onPictogramUsed = () => {},
  onRevertPictogramUsage = () => {},
  clarificationMode = false,
  originalOutput = [],
  intl = null
}) {
  // The original pictures are displayed separately while clarifying. Only
  // operate on the suffix when the current expression still has that prefix.
  const protectedCount = clarificationMode && originalOutput.length &&
    equals(output.slice(0, originalOutput.length), originalOutput)
    ? originalOutput.length : 0;
  const editableOutput = protectedCount ? output.slice(protectedCount) : output;
  const [notice, setNotice] = useState('');
  const [boardPath, setBoardPath] = useState([]);
  const [displayOrdering, setDisplayOrdering] = useState(() =>
    createDisplayOrderingSnapshot(pictogramOrdering)
  );
  const roundLockedRef = useRef(Array.isArray(output) && output.length > 0);
  const roundSelectionsRef = useRef([]);
  const removedUsage = useRef([]);
  const prevOutputLengthRef = useRef(Array.isArray(output) ? output.length : 0);
  const prevSortModeRef = useRef(preferences.pictogramSortMode);

  useEffect(() => {
    const nextOutputLength = Array.isArray(output) ? output.length : 0;
    const prevOutputLength = prevOutputLengthRef.current;
    const prevSortMode = prevSortModeRef.current;
    prevOutputLengthRef.current = nextOutputLength;
    prevSortModeRef.current = preferences.pictogramSortMode;

    if (
      shouldRefreshDisplayOrdering({
        prevOutputLength,
        nextOutputLength,
        prevSortMode,
        nextSortMode: preferences.pictogramSortMode,
        roundLocked: roundLockedRef.current
      })
    ) {
      roundLockedRef.current = nextOutputLength > 0;
      if (nextOutputLength === 0) roundSelectionsRef.current = [];
      const nextSnapshot = createDisplayOrderingSnapshot(pictogramOrdering);
      setDisplayOrdering(prev =>
        JSON.stringify(prev) === JSON.stringify(nextSnapshot)
          ? prev
          : nextSnapshot
      );
    }
  }, [pictogramOrdering, output, preferences.pictogramSortMode]);
  const supplements = useMemo(
    () =>
      clarificationMode && output.length
        ? getClarificationSupplementTiles(output, boards, intl)
        : [],
    [clarificationMode, output, boards, intl]
  );
  const columns = [2, 3, 4].includes(preferences.gridColumns)
    ? preferences.gridColumns
    : 3;
  const fontSize =
    { normal: 18, large: 24, 'extra-large': 32 }[preferences.fontSize] || 18;
  const board = boards.find(item => item.id === activeBoardId) || boards[0];
  const order =
    board?.layout?.tileIds || board?.tiles.map(tile => tile.id) || [];
  const manualTiles = order
    .map(id => board.tiles.find(tile => tile.id === id))
    .filter(Boolean);
  const tiles = sortPictogramsForDisplay(
    manualTiles,
    preferences.pictogramSortMode,
    {
      ...displayOrdering,
      manualOrderByBoard: {
        ...displayOrdering.manualOrderByBoard,
        [board?.id]: order
      }
    },
    board?.id
  );
  const currentPath = boardPath[boardPath.length - 1] === board?.id
    ? boardPath : board ? [board.id] : [];
  const navigate = path => {
    setNotice('');
    setBoardPath(path);
    onJumpBoard(path[path.length - 1]);
  };
  const select = tile => {
    const target = tile.loadBoardId || tile.loadBoard;
    if (target) {
      const next =
        boards.find(item => item.id === target) ||
        boards.find(item => item.name === tile.label);
      if (next) {
        if (next.id !== board.id) navigate([...currentPath, next.id]);
      } else setNotice('目标图板已不存在，请从上方选择其他图板。');
      return;
    }
    setNotice('');
    roundLockedRef.current = true;
    roundSelectionsRef.current.push({ boardId: board.id, tileId: tile.id });
    onPictogramUsed(board.id, tile.id);
    onApplyOutput([...output, tile]);
  };
  const selectSupplement = item => {
    const tailLabels = output
      .slice(-item.appendTiles.length)
      .map(tile => tile.label);
    const alreadyTrailing =
      tailLabels.length === item.appendTiles.length &&
      item.appendTiles.every((tile, index) => tailLabels[index] === tile.label);
    if (alreadyTrailing) return;
    setNotice('');
    roundLockedRef.current = true;
    item.appendTiles.forEach(tile => {
      const targetBoardId = tile.boardId || board?.id;
      roundSelectionsRef.current.push({ boardId: targetBoardId, tileId: tile.id });
      onPictogramUsed(targetBoardId, tile.id);
    });
    onApplyOutput([...output, ...item.appendTiles]);
  };
  return (
    <section aria-label="患者选图表达">
      {clarificationMode && supplements.length > 0 && (
        <div
          className="CommunicationSupportPanel__clarificationSupplements"
          role="group"
          aria-label="当前表达补充动作与否定"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 12
          }}
        >
          {supplements.map(item => (
            <Button
              key={item.id}
              variant="outlined"
              color="primary"
              aria-label={`补充图卡：${item.label}`}
              onClick={() => selectSupplement(item)}
              style={{
                minHeight: 100,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {item.pictures.map((picture, idx) => (
                  <img
                    key={`${item.id}-${idx}`}
                    src={picture.image}
                    alt=""
                    style={{ width: 56, height: 56, objectFit: 'contain' }}
                  />
                ))}
              </span>
              <span>{item.label}</span>
            </Button>
          ))}
        </div>
      )}
      {currentPath.length > 1 && (
        <div className="CommunicationSupportPanel__actions">
          <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(currentPath.slice(0, -1))}>
            返回上一级图片目录
          </Button>
          <Button startIcon={<HomeIcon />} onClick={() => navigate(currentPath.slice(0, 1))}>
            返回图片目录首页
          </Button>
        </div>
      )}
      <div
        role="group"
        aria-label="可选择的图卡"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gap: 12
        }}
      >
        {tiles.map(tile => (
          <Button
            key={tile.id}
            variant="outlined"
            aria-label={`选择图卡：${tile.label}`}
            onClick={() => select(tile)}
            style={{
              minHeight: 120,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              fontSize,
              overflowWrap: 'anywhere'
            }}
          >
            {tile.image && (
              <img
                src={tile.image}
                alt=""
                style={{
                  width: 80,
                  maxWidth: '100%',
                  height: 80,
                  objectFit: 'contain'
                }}
              />
            )}
            <span>{tile.label}</span>
          </Button>
        ))}
      </div>
      {!tiles.length && (
        <p>此图板还没有图卡，请由有编辑权限的成员从设置添加。</p>
      )}
      <details>
        <summary><FolderOpenIcon aria-hidden="true" />文字目录</summary>
        <nav aria-label="选择沟通图板">
          {boards.map(item => (
            <Button
              key={item.id}
              aria-pressed={item.id === board?.id}
              onClick={() => navigate([item.id])}
            >
              {item.name}
            </Button>
          ))}
        </nav>
      </details>
      {notice && <p role="status">{notice}</p>}
      <Output
        selectionOnly
        outputScope={clarificationMode ? 'supplement' : 'expression'}
        intl={intl || EMPTY_OBJECT}
        output={editableOutput}
        cancelSpeech={onCancelSpeech}
        changeOutput={next => {
          // Native deletion only removes a suffix here. Restore usage with undo.
          const delta = next.length - editableOutput.length;
          if (delta < 0) {
            const removed = roundSelectionsRef.current.splice(delta);
            removed.forEach(item => onRevertPictogramUsage(item.boardId, item.tileId));
            removedUsage.current = [...removedUsage.current, removed].slice(-20);
          } else if (delta > 0) {
            const restored = removedUsage.current.pop() || [];
            restored.forEach(item => onPictogramUsed(item.boardId, item.tileId));
            roundSelectionsRef.current.push(...restored);
          }
          onApplyOutput(protectedCount ? [...originalOutput, ...next] : next);
        }}
      />
    </section>
  );
}
