import { careErrorMessage } from './careErrors';

test('trial approval and restricted transfer offer the corresponding next action', () => {
  expect(careErrorMessage({ code: 'TRIAL_APPROVAL_REQUIRED' })).toContain('联系审核人员');
  expect(careErrorMessage({ code: 'TRIAL_ADMIN_TRANSFER_RESTRICTED' })).toContain('先移除其他协作者');
});

test('invitation throttles do not imply loss of existing access or successful joining', () => {
  expect(
    careErrorMessage({ data: { code: 'CARE_INVITATION_ACCEPT_RATE_LIMITED' } })
  ).toContain('已有档案和本机沟通仍可使用');
  expect(
    careErrorMessage({
      data: { code: 'CARE_INVITATION_ACCEPT_RATE_LIMIT_UNAVAILABLE' }
    })
  ).toContain('尚未加入');
});

test('creation throttles preserve local use and distinguish unavailable limit storage', () => {
  for (const kind of ['FAMILY', 'PROFILE']) {
    expect(
      careErrorMessage({ data: { code: `CARE_${kind}_CREATE_RATE_LIMITED` } })
    ).toContain('本机沟通仍可使用');
    expect(
      careErrorMessage({
        data: { code: `CARE_${kind}_CREATE_RATE_LIMIT_UNAVAILABLE` }
      })
    ).toContain('尚未创建');
  }
});

test('network outage retains a distinct message from authentication and revocation', () => {
  expect(careErrorMessage(new TypeError('Failed to fetch'))).toContain(
    '待同步修改会在恢复连接后上传'
  );
  expect(
    careErrorMessage({ status: 401, message: 'Failed to fetch' })
  ).toContain('登录已失效');
  expect(
    careErrorMessage({ status: 403, code: 'PROFILE_ACCESS_DENIED' })
  ).toContain('撤销或尚未授权');
  expect(careErrorMessage(new TypeError('Unexpected programming error'))).toBe(
    'Unexpected programming error'
  );
});

test('maps public trial claim outcomes without implying payment or email delivery', () => {
  expect(
    careErrorMessage({ data: { code: 'TRIAL_NOT_CONFIGURED' } })
  ).toContain('尚未配置');
  expect(
    careErrorMessage({ data: { code: 'TRIAL_FAMILY_ALREADY_CLAIMED' } })
  ).toContain('已经领取过');
  expect(
    careErrorMessage({ data: { code: 'CARE_TRIAL_RATE_LIMITED' } })
  ).toContain('过于频繁');
  expect(
    careErrorMessage({ data: { code: 'CARE_TRIAL_UNAVAILABLE' } })
  ).toContain('未完成');
  expect(careErrorMessage({ data: { code: 'TRIAL_CLAIM_CORRUPT' } })).toContain(
    '联系支持人员处理'
  );
  expect(
    careErrorMessage({ data: { code: 'FAMILY_MEDIA_QUOTA_EXCEEDED' } })
  ).toContain('存储空间或文件数已达上限');
  expect(
    careErrorMessage({ data: { code: 'MEDIA_QUOTA_NOT_CONFIGURED' } })
  ).toContain('尚未配置');
  expect(
    careErrorMessage({ data: { code: 'MEDIA_UPLOAD_PENDING_RECONCILIATION' } })
  ).toContain('本地修改仍待同步');
  expect(
    careErrorMessage({ data: { code: 'MEDIA_UPLOAD_RECONCILIATION_REQUIRED' } })
  ).toContain('需要核对');
  expect(
    careErrorMessage({ data: { code: 'MEDIA_QUOTA_RECONCILIATION_REQUIRED' } })
  ).toContain('额度状态需要核对');
  expect(careErrorMessage({ data: { code: 'MEDIA_FILE_DELETED' } })).toContain(
    '不能继续上传此版本'
  );
});

test('server JSON auth and service failures retain distinct recovery instructions', () => {
  expect(careErrorMessage({ code: 'AI_REQUEST_INPUT_CHANGED' })).toContain(
    '已停止再次发送'
  );
  expect(
    careErrorMessage({
      response: { data: { error: { code: 'USAGE_ID_REUSED' } } }
    })
  ).toContain('不会另建请求重复扣费');
  expect(careErrorMessage({ data: { code: 'LOGIN_REQUIRED' } })).toContain(
    '重新登录'
  );
  const forbidden = careErrorMessage({
    status: 403,
    data: { code: 'USER_ACCESS_FORBIDDEN' }
  });
  expect(forbidden).toContain('家庭授权');
  expect(forbidden).not.toContain('联网后可继续同步');
  for (const code of ['SERVICE_UNAVAILABLE', 'INTERNAL_SERVER_ERROR']) {
    const message = careErrorMessage({
      response: { status: 503, data: { code } }
    });
    expect(message).toContain('本地内容和待同步修改仍保留');
    expect(message).not.toContain('重新登录');
  }
});

test('maps enhancement 503, unknown 5xx, and Axios network errors to Chinese local-preservation guidance without raw Axios status strings', () => {
  for (const code of [
    'COMMUNICATION_RATE_LIMIT_UNAVAILABLE',
    'COMMUNICATION_AI_TOKEN_QUOTA_UNAVAILABLE'
  ]) {
    const msg = careErrorMessage({
      message: 'Request failed with status code 503',
      response: {
        status: 503,
        data: { error: { code, message: 'limit store unavailable' } }
      }
    });
    expect(msg).toContain('云端服务暂时不可用');
    expect(msg).toContain('本地内容');
    expect(msg).not.toContain('Request failed');
  }
  for (const code of [
    'AI_RESEGMENT_CONFIGURATION_INVALID',
    'AI_SENTENCE_CONFIGURATION_INVALID'
  ]) {
    const msg = careErrorMessage({
      message: 'Request failed with status code 503',
      response: { status: 503, data: { error: { code } } }
    });
    expect(msg).toContain('本地沟通仍可使用');
    expect(msg).not.toContain('Request failed');
  }
  const unknown503 = careErrorMessage({
    message: 'Request failed with status code 503',
    response: { status: 503, data: { code: 'FUTURE_UPSTREAM_503' } }
  });
  expect(unknown503).toContain('云端服务暂时不可用');
  expect(unknown503).not.toContain('Request failed');

  const unknown502 = careErrorMessage({
    message: 'Request failed with status code 502',
    response: { status: 502, data: { code: 'BAD_GATEWAY' } }
  });
  expect(unknown502).toContain('云端暂时无法完成此操作');
  expect(unknown502).not.toContain('Request failed');

  const axiosOffline = careErrorMessage({
    code: 'ERR_NETWORK',
    message: 'Network Error'
  });
  expect(axiosOffline).toContain('暂时无法连接云端');
  expect(axiosOffline).not.toContain('Network Error');
});
