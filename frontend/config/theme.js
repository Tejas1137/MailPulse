import { theme as antdTheme } from 'antd';

export const appTheme = {
  algorithm: antdTheme.defaultAlgorithm,
  token: {
    colorPrimary: '#4F46E5',
    colorInfo: '#4F46E5',
    colorSuccess: '#16A34A',
    colorWarning: '#D97706',
    colorError: '#DC2626',
    colorBgLayout: '#F5F7FB',
    colorBgContainer: '#FFFFFF',
    borderRadius: 8,
    borderRadiusLG: 12,
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',
    fontSize: 14,
    wireframe: false,
  },
  components: {
    Layout: {
      siderBg: '#0F172A',
      headerBg: '#FFFFFF',
      headerPadding: '0 24px',
      headerHeight: 64,
      bodyBg: '#F5F7FB',
      triggerBg: '#1E293B',
      triggerColor: '#CBD5E1',
    },
    Menu: {
      darkItemBg: '#0F172A',
      darkSubMenuItemBg: '#0F172A',
      darkItemSelectedBg: '#4F46E5',
      darkItemColor: '#CBD5E1',
      darkItemHoverColor: '#FFFFFF',
      darkItemHoverBg: '#1E293B',
      itemBorderRadius: 8,
      itemMarginInline: 8,
    },
    Card: {
      paddingLG: 20,
    },
    Button: {
      controlHeight: 38,
      fontWeight: 500,
    },
    Breadcrumb: {
      fontSize: 13,
    },
  },
};
