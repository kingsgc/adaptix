import { DimensionValue, useWindowDimensions, ViewStyle } from 'react-native';

export const BREAKPOINTS = {
    MOBILE: 480,
    TABLET: 768,
    DESKTOP: 1024,
    WIDE: 1440,
};

export const MAX_CONTENT_WIDTH = 1200;

export function useResponsive() {
    const { width, height, scale, fontScale } = useWindowDimensions();

    const isMobile = width < BREAKPOINTS.TABLET;
    const isTablet = width >= BREAKPOINTS.TABLET && width < BREAKPOINTS.DESKTOP;
    const isDesktop = width >= BREAKPOINTS.DESKTOP;
    const isWide = width >= BREAKPOINTS.WIDE;

    // Responsive scaling factors
    const spacingScale = isMobile ? 1 : isTablet ? 1.2 : 1.5;
    const fontScaleFactor = isMobile ? 1 : isTablet ? 1.1 : 1.2;

    const spacing = {
        xs: 4 * spacingScale,
        sm: 8 * spacingScale,
        md: 16 * spacingScale,
        lg: 24 * spacingScale,
        xl: 32 * spacingScale,
        xxl: 48 * spacingScale,
    };

    const fontSizes = {
        xs: 12 * fontScaleFactor,
        sm: 14 * fontScaleFactor,
        md: 16 * fontScaleFactor,
        lg: 18 * fontScaleFactor,
        xl: 20 * fontScaleFactor,
        xxl: 24 * fontScaleFactor,
        huge: 32 * fontScaleFactor,
    };

    const contentWidth = isDesktop ? width : Math.min(width * 0.95, MAX_CONTENT_WIDTH);

    // Dynamic grid values
    const numColumns = isMobile ? 1 : 2;

    // Standard container style for centering content on large screens
    const containerStyle: ViewStyle = {
        flex: 1,
        width: '100%' as DimensionValue,
        maxWidth: '100%',
        alignSelf: 'center',
    };

    const sideBarWidth = isDesktop ? 280 : isTablet ? 80 : 0;

    return {
        width,
        height,
        scale,
        fontScale,
        isMobile,
        isTablet,
        isDesktop,
        isWide,
        spacingScale,
        fontScaleFactor,
        spacing,
        fontSizes,
        contentWidth,
        numColumns,
        containerStyle,
        sideBarWidth,
        BREAKPOINTS,
        MAX_CONTENT_WIDTH,
    };
}
