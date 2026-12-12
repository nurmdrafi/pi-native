# Google Analytics Data API: Node.js

Official client: `@google-analytics/data`. See the [Node.js reference](https://googleapis.dev/nodejs/analytics-data/latest/index.html) and [Data API quickstart](https://developers.google.com/analytics/devguides/reporting/data/v1/quickstart). Install only with approval and using the project's package manager.

## Setup

If needed, after approval, enable and verify the service in the intended Cloud project:

```sh
gcloud services enable analyticsdata.googleapis.com --quiet
gcloud services list --enabled --filter="analyticsdata.googleapis.com"
```

For local ADC, after approval, an interactive login can request read-only scopes:

```sh
gcloud auth application-default login --scopes="https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/analytics.readonly"
```

If tools are missing, ask before installing them. For npm, the package command is `npm install @google-analytics/data`.

## Run a report

With ADC configured and an identity authorized to read the GA4 property:

```js
const {BetaAnalyticsDataClient} = require('@google-analytics/data');

async function runReport(propertyId) {
  const client = new BetaAnalyticsDataClient();
  const [response] = await client.runReport({
    property: `properties/${propertyId}`,
    dateRanges: [{startDate: '7daysAgo', endDate: 'today'}],
    dimensions: [{name: 'city'}],
    metrics: [{name: 'activeUsers'}],
  });
  for (const row of response.rows || []) {
    console.log(row.dimensionValues?.[0]?.value, row.metricValues?.[0]?.value);
  }
}

// Supply the property ID from the application's configuration.
```

## Schema and compatibility

Common dimensions: `city`, `country`, `date` (YYYYMMDD), `deviceCategory`, `eventName`, and `pageTitle`. Common metrics: `activeUsers`, `eventCount`, `sessions`, `screenPageViews`, and `totalRevenue`. These are examples, not the complete schema. Use `getMetadata({property: 'properties/PROPERTY_ID'})` to retrieve available fields when connected.

Some dimensions and metrics cannot be combined. An `INVALID_ARGUMENT` can indicate incompatibility. Check before reporting:

```js
async function checkCompatibility(client, propertyId) {
  const [result] = await client.checkCompatibility({
    property: `properties/${propertyId}`,
    dimensions: [{name: 'itemName'}, {name: 'date'}],
    metrics: [{name: 'activeUsers'}, {name: 'totalRevenue'}],
  });
  for (const item of result.dimensionCompatibilities || []) {
    console.log(item.dimensionMetadata?.apiName, item.compatibility);
  }
  for (const item of result.metricCompatibilities || []) {
    console.log(item.metricMetadata?.apiName, item.compatibility);
  }
}
```

Consult current API documentation for the full schema, quotas, and reporting limitations.

Adapted from Google's [Node.js Data reference](https://github.com/google/skills/blob/28e9c53a55d63aba90db1b675ed06f24278a6455/skills/analytics/google-analytics-data-api-basics/references/nodejs.md), Apache 2.0; setup and example modified.
