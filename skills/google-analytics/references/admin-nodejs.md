# Google Analytics Admin API: Node.js

Official client: `@google-analytics/admin`. See the [Node.js reference](https://googleapis.dev/nodejs/analytics-admin/latest/index.html). Install only with approval and using the project's package manager.

## Setup

If needed, after approval, enable and verify the service in the intended Cloud project:

```sh
gcloud services enable analyticsadmin.googleapis.com --quiet
gcloud services list --enabled --filter="analyticsadmin.googleapis.com"
```

For local ADC, after approval, an interactive login can request read-only scopes:

```sh
gcloud auth application-default login --scopes="https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/analytics.readonly"
```

Configuration changes need the `analytics.edit` scope and suitable Analytics permissions. If tools are missing, ask before installing them. For npm, the package command is `npm install @google-analytics/admin`.

## List accounts and properties

With ADC configured and an identity authorized to access Analytics accounts:

```js
const {AnalyticsAdminServiceClient} = require('@google-analytics/admin');

async function listAccounts() {
  const client = new AnalyticsAdminServiceClient();
  const [summaries] = await client.listAccountSummaries();
  for (const summary of summaries) {
    console.log(summary.displayName, summary.account);
    for (const property of summary.propertySummaries || []) {
      console.log(property.displayName, property.property);
    }
  }
}

listAccounts().catch(console.error);
```

## Use cases

The Admin API covers data access reports; account summaries and account provisioning; account management and change history; properties and retention; conversion and key events; custom dimensions and metrics; data streams and Measurement Protocol secrets; and Firebase and Google Ads links.

Upstream identifies these as v1alpha-only: account and property access bindings; rollup properties and subproperties; user-data collection acknowledgement; attribution, retention, Google signals, reporting identity and user-provided data settings; AdSense, BigQuery, Display & Video 360 and Search Ads 360 links; audiences, channel groups, calculated metrics, expanded data sets, reporting annotations, stream event creation rules, SKAdNetwork conversion schemas, and user deletion requests. Availability can change; verify the version and permissions for the specific operation.

Check the [Admin API documentation](https://developers.google.com/analytics/devguides/config/admin/v1) for operation-specific versions and permissions before changing resources.

Adapted from Google's [Node.js Admin reference](https://github.com/google/skills/blob/28e9c53a55d63aba90db1b675ed06f24278a6455/skills/analytics/google-analytics-admin-api-basics/references/nodejs.md), Apache 2.0; setup and example modified.
