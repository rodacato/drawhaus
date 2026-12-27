import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { MaintenanceMode } from "../../../application/helpers/maintenance-mode";
import {
  startMaintenanceWatch,
  stopMaintenanceWatch,
} from "../../../infrastructure/services/maintenance-watch";
import { InMemorySiteSettingsRepository } from "../../fakes/in-memory-site-settings-repository";

const settled = () => new Promise((resolve) => setImmediate(resolve));

async function tick(ms: number) {
  mock.timers.tick(ms);
  await settled();
}

describe("maintenance watch", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setInterval"] }));
  afterEach(() => {
    stopMaintenanceWatch();
    mock.timers.reset();
  });

  it("knows the setting from the start, and a change made elsewhere a few seconds later", async () => {
    const settings = new InMemorySiteSettingsRepository();
    settings.current.maintenanceMode = true;
    const maintenance = new MaintenanceMode(settings);

    await startMaintenanceWatch(maintenance);
    assert.equal(maintenance.isOn, true);

    settings.current.maintenanceMode = false;
    await tick(5_000);
    assert.equal(maintenance.isOn, false);
  });

  it("keeps what it knew while the database does not answer", async () => {
    const settings = new InMemorySiteSettingsRepository();
    settings.current.maintenanceMode = true;
    const maintenance = new MaintenanceMode(settings);
    await startMaintenanceWatch(maintenance);
    const get = settings.get.bind(settings);
    settings.get = async () => {
      throw new Error("down");
    };

    await tick(5_000);
    assert.equal(maintenance.isOn, true);

    settings.get = get;
    settings.current.maintenanceMode = false;
    await tick(5_000);
    assert.equal(maintenance.isOn, false);
  });
});
