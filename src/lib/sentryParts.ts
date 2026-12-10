/*
 * The parts of Sentry the website uses (lib/errorTracking.ts loads this file on demand). Named
 * one by one so the build leaves out the rest (session replay, feedback, tracing): importing
 * '@sentry/browser' whole on demand would ship all of it.
 */
export {
  breadcrumbsIntegration,
  browserApiErrorsIntegration,
  captureException,
  dedupeIntegration,
  eventFiltersIntegration,
  globalHandlersIntegration,
  httpContextIntegration,
  init,
  linkedErrorsIntegration,
  setTag,
  withScope,
} from '@sentry/browser';
