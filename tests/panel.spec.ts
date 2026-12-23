import { test, expect } from '@grafana/plugin-e2e';

test('should display empty data state when panel data is empty', async ({
  gotoPanelEditPage,
  readProvisionedDashboard,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const panelEditPage = await gotoPanelEditPage({ dashboard, id: '2' });
  await expect(panelEditPage.panel.locator).toContainText('unfold.');
  await expect(panelEditPage.panel.locator).toContainText('Developed by Dilara Işık');
  await expect(panelEditPage.panel.locator).toContainText('No Process Data Available');
});

test('should display process overview and funnel stages when valid stage data is passed', async ({
  gotoPanelEditPage,
  readProvisionedDashboard,
  page,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const panelEditPage = await gotoPanelEditPage({ dashboard, id: '1' });
  await expect(page.getByTestId('unfold-panel')).toBeVisible();
  await expect(page.getByTestId('unfold-overview')).toBeVisible();
  await expect(page.getByTestId('unfold-funnel')).toBeVisible();
  await expect(page.getByTestId('largest-dropoff-badge')).toBeVisible();
});

test('should expose Unfold panel options', async ({
  gotoPanelEditPage,
  readProvisionedDashboard,
  page,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const panelEditPage = await gotoPanelEditPage({ dashboard, id: '1' });
  await expect(page.getByTestId('unfold-threshold-badge')).toContainText('25%');
  await expect(panelEditPage.getCustomOptions('Unfold')).toBeDefined();
});
