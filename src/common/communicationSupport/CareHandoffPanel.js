import React, { useState } from 'react';
import { addCareHandoff, careHandoffs } from './careHandoff';

export default function CareHandoffPanel({
  ui,
  runtime,
  engine,
  data,
  busy,
  run,
  canEdit
}) {
  const { Box, Text, Input, Button, Image } = ui;
  const [text, setText] = useState('');
  const notes = careHandoffs(data);
  const choices = Object.values(data.resources).filter(
    item => !item.deleted && item.alternatives?.length
  );
  const choose = (item, value) =>
    run(async () => {
      await engine.edit(item.kind, item.id, value, 'put', {
        baseVersion: item.version,
        resolveAlternatives: true
      });
      await engine.sync();
    });
  if (!canEdit && !notes.length) return null;
  return (
    <Box>
      <Text>换班交接</Text>
      {canEdit && (
        <Box>
          <Text>有权查看此档案的成员可读。沟通历史不会自动分享。</Text>
          <Input value={text} onValue={setText} placeholder="给下一班的留言" />
          <Button
            disabled={busy || !text.trim()}
            onClick={() =>
              run(async () => {
                await addCareHandoff(engine, await runtime.newId(), text);
                setText('');
                await engine.sync();
              })
            }
          >
            保存交接留言
          </Button>
        </Box>
      )}
      {notes.map(item => (
        <Text key={item.id}>
          {item.pending ? '待同步 · ' : ''}
          {item.value.message}
        </Text>
      ))}
      {canEdit &&
        choices.map(item => (
          <Box key={item.kind + ':' + item.id}>
            <Text>
              {item.kind === 'board'
                ? '两人改过同一图板，已合并新增图卡。请核对顺序。'
                : '两人改过同一张图卡，请选择要保留的内容。'}
            </Text>
            {item.alternatives.map((value, index) => {
              if (item.kind === 'board')
                return (
                  <Text key={index}>
                    {value.name} ·{' '}
                    {value.tileIds
                      .map(id => data.resources['tile:' + id]?.value?.label)
                      .filter(Boolean)
                      .join('、')}
                  </Text>
                );
              const asset = data.media[value.mediaId];
              return (
                <Box key={index}>
                  {asset && (
                    <Image src={`data:${asset.type};base64,${asset.data}`} />
                  )}
                  <Button
                    disabled={busy || item.pending}
                    onClick={() => choose(item, value)}
                  >
                    保留「{value.label}」
                    {value.vocalization && value.vocalization !== value.label
                      ? ' · ' + value.vocalization
                      : ''}
                  </Button>
                </Box>
              );
            })}
            {item.kind === 'board' && (
              <Box>
                <Text>
                  当前图板「{item.value.name}」 ·{' '}
                  {item.value.tileIds
                    .map(id => data.resources['tile:' + id]?.value?.label)
                    .filter(Boolean)
                    .join('、')}
                </Text>
                <Button
                  disabled={busy || item.pending}
                  onClick={() => choose(item, item.value)}
                >
                  确认当前图板和顺序
                </Button>
              </Box>
            )}
          </Box>
        ))}
    </Box>
  );
}
