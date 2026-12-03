import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export const isExpoGoRuntime = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

const getConfiguredScheme = () => {
  const scheme = Constants.expoConfig?.scheme;
  if (Array.isArray(scheme)) return scheme[0] ?? 'adaptix-ai';
  return scheme || 'adaptix-ai';
};

export const createAuthRedirectUrl = (path: string) => {
  if (Platform.OS === 'web') {
    return Linking.createURL(`/${path.replace(/^\/+/, '')}`);
  }

  if (isExpoGoRuntime) {
    return Linking.createURL(path.replace(/^\/+/, ''));
  }

  return Linking.createURL(path.replace(/^\/+/, ''), {
    scheme: getConfiguredScheme(),
  });
};

export const parseAuthCallbackUrl = (url: string | null) => {
  if (!url) {
    return {
      code: '',
      accessToken: '',
      refreshToken: '',
      error: '',
      errorDescription: '',
      type: '',
    };
  }

  const [base, fragment = ''] = url.split('#');
  const queryIndex = base.indexOf('?');
  const queryString = queryIndex >= 0 ? base.slice(queryIndex + 1) : '';
  const query = new URLSearchParams(queryString);
  const hash = new URLSearchParams(fragment);

  const getValue = (key: string) => hash.get(key) || query.get(key) || '';

  return {
    code: getValue('code'),
    accessToken: getValue('access_token'),
    refreshToken: getValue('refresh_token'),
    error: getValue('error'),
    errorDescription: getValue('error_description'),
    type: getValue('type'),
  };
};
