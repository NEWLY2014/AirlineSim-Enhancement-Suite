/** Shared contracts. Declarations only: these never create browser globals. */
declare namespace AESModel {
    type NotificationType = 'success' | 'warning' | 'error';
    interface NotificationOptions {
        type?: NotificationType;
        duration?: number;
        fadeDuration?: number;
    }
    type Cabin = 'Y' | 'C' | 'F' | 'Cargo';
    interface PricingStep {
        min: number;
        max: number;
        name: string;
        step: number;
    }
    interface PricingPoint { load: number; change: number }
    interface PricingRecommendation {
        mode?: 'steps' | 'curve';
        points?: PricingPoint[];
        maxPrice: number;
        minPrice: number;
        steps: PricingStep[];
    }
    interface InventoryPricingSettings {
        mode?: 'steps' | 'curve';
        autoAnalysisSave: number;
        autoPriceUpdate: number;
        autoClose: number;
        showReferenceRecommendation: number;
        recommendation: Record<Cabin, PricingRecommendation>;
        historyTable: {
            showNow: number;
            showOnlyPricing: number;
            numberOfDates: string;
        };
    }
    interface Airline {
        id: string | null;
        name: string | null;
        code: string;
        displayName: string;
    }
}

declare namespace AESModel {
    interface FrontendSettings extends Record<string, unknown> {
        theme?: string;
        fixedEnterpriseId?: string | number;
        server?: { time?: string; [key: string]: unknown };
    }
    interface StoredAirline extends Record<string, unknown> {
        id?: string | null;
        code?: string;
    }
    type WaitResult = Element | ArrayLike<Element> | boolean | string | number | null | undefined;
    type WaitTarget = string | string[] | (() => WaitResult);
    type Initializer = () => void | Promise<void>;
    type DashboardPhase = 'waiting-context' | 'reading-settings' | 'settings-failed' | 'mounted';
    interface FeatureStatus {
        stage: 'not-started' | 'entered' | 'initializing' | 'waiting-target' | 'target-ready' | 'failed';
        lastRead?: 'reading' | 'retrying' | 'ok' | 'failed';
        retries: number;
        timeouts: number;
    }
    interface StartupStatus {
        features?: Record<string, FeatureStatus>;
        version: string;
        readyState: DocumentReadyState;
        sharedComponentsAvailable: boolean;
        storageInterfaceAvailable: boolean;
        preferenceReadStatus?: 'pending' | 'ready' | 'timeout' | 'error';
        menuMounted: boolean;
        dashboardPhase?: DashboardPhase | 'not-started';
        dashboardTargetPresent?: boolean;
        dashboardPanelPresent?: boolean;
        dashboardSelectorPresent?: boolean;
        menuOwnedByCurrentInstance?: boolean | null;
        menuTriggerHasLayout?: boolean;
        menuHasLayout?: boolean;
        menubarPresent?: boolean;
        serverErrorDocument: boolean;
        failureCode: string | null;
    }
    interface WaitOptions {
        scriptName?: string;
        debounce?: number;
        timeout?: number;
        root?: Node;
        onTimeout?: Initializer;
        errorMessage?: string;
    }
    interface LogEntry {
        time: string;
        level: string;
        source: string;
        message: string;
        url: string;
        version: string;
        details?: object;
    }
}

/** Optional page data is always checked at the runtime boundary. */
declare var frontendSettings: unknown;

declare namespace AESModel {
    interface MenuItem {
        label?: string;
        isHeader?: boolean;
        isDivider?: boolean;
        href?: string;
        newWindow?: boolean;
        icon?: { className: string };
        action?: () => void;
    }
}
