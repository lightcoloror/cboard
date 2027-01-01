import { reviewCue, visualHint } from '../../../common/communicationSupport/pictureReviewPolicy';
import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import API from '../../../api';
import { searchExpressionPictograms, EXPRESSION_PICTOGRAM_MATCH_TYPES } from '../../../common/communicationSupport/expressionPictogramSearch';
import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';
import { getLocalPictogramCandidates } from '../../../common/communicationSupport/pictogramSemantics';
import { resolveCommunicationTileLabel } from '../../../common/communicationSupport/resolvers';
import { isPictogramAllowedInContext } from '../../../common/communicationSupport/pictogramSearchContext';
import { createImageRepairOperation } from '../../../common/communicationSupport/imageRepair';
import { readPersonalImageBlob } from './PersonalImageManager.component';

export default function ExpressionPictureSearch({ boards, intl, output, onAdd, onOnlineSearch, onPreparingChange, confirmedPicture, onRejectPicture, expanded }) {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [choices, setChoices] = useState([]);
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(false);
  const [saving, setSaving] = useState(false);
  const request = useRef(0);
  const currentOutput = useRef(output);
  currentOutput.current = output;
  const operation = useRef(null);
  if (!operation.current) operation.current = createImageRepairOperation();
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current += 1;
      operation.current.cancel();
      if (pending.current) onPreparingChange?.(false);
    };
  }, [onPreparingChange]);
  const isAllowed = (term, tile) => isPictogramAllowedInContext(term, tile, {
    prefix: output.map(item => item.label).join(''), previousTile: output[output.length - 1],
    label: resolveCommunicationTileLabel(tile, intl)
  });
  const visibleChoices = choices.filter(tile => isAllowed(searched, tile));

  function addToExpression(tile) {
    // The result belongs to the insertion point before this word was added.
    request.current += 1;
    setSearched('');
    setChoices([]);
    setNotice('');
    onAdd({ ...tile, label: searched, vocalization: searched });
  }

  async function adopt(tile) {
    if (!online) {
      addToExpression(tile);
      return;
    }
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    onPreparingChange?.(true);
    const version = request.current;
    try {
      const image = await operation.current.prepare(
        JSON.stringify([version, tile.id, tile.image]),
        async () => readPersonalImageBlob(await API.downloadCommunicationPictogram(tile))
      );
      if (!image || !mounted.current || version !== request.current) return;
      if (currentOutput.current !== output) {
        setNotice('图序已变动，请核对当前表达后再选图。');
        return;
      }
      addToExpression({ ...tile, image });
    } catch (_) {
      if (mounted.current && version === request.current)
        setNotice('图片下载或核验失败，可重试或保留文字。');
    } finally {
      pending.current = false;
      if (mounted.current) {
        setSaving(false);
        onPreparingChange?.(false);
      }
    }
  }

  async function search(event) {
    event.preventDefault();
    const term = query.trim();
    if (!term) return;
    const version = ++request.current;
    const catalog = buildCommunicationTileCatalog(boards, intl);
    const exact = searchExpressionPictograms(boards, term, { intl }).matches
      .filter(({ tile, matchType }) => tile.image && [EXPRESSION_PICTOGRAM_MATCH_TYPES.exactLabel,
        EXPRESSION_PICTOGRAM_MATCH_TYPES.exactSynonym].includes(matchType))
      .map(({ tile }) => tile);
    const equivalents = getLocalPictogramCandidates(term, catalog)
      .filter(item => item.relation === 'equivalent').map(item => item.item.tile);
    const saved = confirmedPicture?.(term);
    const localById = new Map();
    for (const tile of [saved, ...exact, ...equivalents]) {
      if (tile && !localById.has(tile.id) && isAllowed(term, tile)) {
        localById.set(tile.id, tile);
      }
    }
    const local = [...localById.values()].slice(0, 6);
    setSearched(term);
    setChoices(local);
    setOnline(false);
    setNotice(local.length ? '请核对图卡意思，再加入表达。' : '本机没有找到同名或等义图卡。');
    if (local.length || !onOnlineSearch) return;
    setNotice('正在查找公开图卡。');
    try {
      const online = await onOnlineSearch(term);
      if (version !== request.current) return;
      setChoices(online);
      setOnline(true);
      setNotice(online.length ? '请核对补图候选的意思，再加入表达。' : '没有找到公开图卡，可以保留文字。');
    } catch (_) {
      if (version === request.current) setNotice('公开补图暂不可用，可以保留文字。');
    }
  }

  const searchContent = <>
    <form onSubmit={search}>
      <label htmlFor="expression-picture-query">要找的图卡词</label>
      <input id="expression-picture-query" value={query} maxLength={48} disabled={saving} onChange={event => {
        request.current += 1;
        setQuery(event.target.value);
        setSearched('');
        setChoices([]);
        setNotice('');
      }} />
      <Button type="submit" disabled={saving || !query.trim()}>查找图卡</Button>
    </form>
    {notice && <p role="status">{saving ? '正在保存图片以供离线使用。' :
      choices.length && !visibleChoices.length ? '没有适合当前语境的图卡，可以保留文字。' : notice}</p>}
    {online && reviewCue(searched) && <p>{reviewCue(searched)}</p>}
    {visibleChoices.slice(0, online ? 3 : 6).map(tile => <div key={tile.id}>
      <Button aria-label={`加入图卡：${searched}`}
      disabled={saving} onClick={() => adopt(tile)}>
      <img src={tile.image} alt="" width="72" height="72" />{resolveCommunicationTileLabel(tile, intl) || searched}
      {online && <small>{visualHint(tile.visualReview)}</small>}
      </Button>
      {online && onRejectPicture && <Button disabled={saving} onClick={() => {
        try {
          if (!onRejectPicture(searched, tile)) throw Error('stale');
          setChoices(current => current.filter(item => item.id !== tile.id));
          setNotice(visibleChoices.length > 1 ? '已排除这张图。' : '可再查找图卡，或保留文字。');
        } catch (_) { setNotice('未能记住这次选择，请重新查找。'); }
      }}>这张不合适</Button>}
    </div>)}
    {searched && <Button onClick={() => {
      if (saving) operation.current.cancel();
      addToExpression({ textOnly: true });
      onPreparingChange?.(false);
    }}>
      保留文字：{searched}
    </Button>}
  </>;
  if (expanded) return <section className="ExpressionPictureSearch" aria-label="按词找图">{searchContent}</section>;
  return <details className="ExpressionPictureSearch">
    <summary>找图或补图</summary>
    {searchContent}
  </details>;
}

ExpressionPictureSearch.propTypes = {
  boards: PropTypes.arrayOf(PropTypes.object).isRequired,
  intl: PropTypes.object,
  output: PropTypes.arrayOf(PropTypes.object).isRequired,
  onAdd: PropTypes.func.isRequired,
  onOnlineSearch: PropTypes.func,
  confirmedPicture: PropTypes.func,
  onRejectPicture: PropTypes.func,
  expanded: PropTypes.bool,
  onPreparingChange: PropTypes.func
};
