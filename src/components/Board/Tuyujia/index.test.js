import TuyujiaPanel from './index';
import TuyujiaPanelContainer, {
  mapStateToProps
} from './TuyujiaPanel.container';

describe('Tuyujia board entrypoint', () => {
  test('re-exports the compatibility container', () => {
    expect(TuyujiaPanel).toBe(TuyujiaPanelContainer);
  });
  test('passes the authenticated legacy account ID and ignores a signed-out ID', () => {
    const mapAccount = userData =>
      mapStateToProps({ board: {}, app: { userData } }, {}).accountId;
    expect(mapAccount({ _id: 'account-a', authToken: 'token' })).toBe(
      'account-a'
    );
    expect(mapAccount({ id: 'account-b', authToken: 'token' })).toBe(
      'account-b'
    );
    expect(mapAccount({ id: 'account-a' })).toBe('');
  });
});
