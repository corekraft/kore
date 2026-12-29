import assert from "node:assert/strict";
import { test } from "vitest";
import {
  componentValues,
  loadRepository,
  type Component,
  type Repository,
} from "../../src/config/index.js";

const nonprodServerConfig =
  "infra/environments/nonprod/values/openbao-server-config.yaml";

function openbaoComponent(repository: Repository): Component {
  const component = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  assert.ok(component, "openbao is a catalog component");
  return component;
}

function withOpenbao(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, openbao: on },
    },
  };
}

function withNonprodServerConfig(repository: Repository): Repository {
  const layers = repository.environment.componentValues?.openbao ?? [];
  return {
    ...repository,
    environment: {
      ...repository.environment,
      componentValues: {
        ...repository.environment.componentValues,
        openbao: [...layers, nonprodServerConfig],
      },
    },
  };
}

test("the openbao component declares that kore filters its layers by valuesFlags, so the judge may match an overlay layer it gates", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(openbaoComponent(repository).layersFilteredByValuesFlags, true);
});

test("the nonprod server config reaches Helm only while the openbao flag is on", async () => {
  const repository = withNonprodServerConfig(await loadRepository("nonprod"));
  const component = openbaoComponent(repository);
  assert.equal(
    componentValues(withOpenbao(repository, false), component).includes(
      nonprodServerConfig,
    ),
    false,
  );
  assert.equal(
    componentValues(withOpenbao(repository, true), component).includes(
      nonprodServerConfig,
    ),
    true,
  );
});
