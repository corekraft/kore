const dataKey = "digests.json";

export function openLedger({ api, token, namespace, name, fetch }) {
  const url = `${api}/api/v1/namespaces/${namespace}/configmaps/${name}`;
  const where = `the ConfigMap ${namespace}/${name}`;
  async function nextStep(response) {
    if (response.status === 403 || response.status === 404) {
      return "Check that the chart made the ConfigMap, the Role and the RoleBinding, then run the Job again.";
    }
    const said = await response.json().then(
      (body) => body?.message,
      () => undefined,
    );
    const next =
      response.status === 429 || response.status >= 500
        ? "The API failed for a short time. Run the Job again. If it repeats, ask agent-runtime."
        : "Ask agent-runtime.";
    return said ? `It said: ${said.replace(/\.?$/, ".")} ${next}` : next;
  }
  async function call(verb, init) {
    const response = await fetch(url, {
      ...init,
      method: verb,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
    });
    if (response.status === 409) {
      throw new Error(
        `${where} changed while the Job ran. Nothing was written. Run the Job again.`,
      );
    }
    if (!response.ok) {
      throw new Error(
        `The Kubernetes API answered ${response.status} to the ${verb} of ${where}. ${await nextStep(response)}`,
      );
    }
    return response.json();
  }
  function parsed(text) {
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new Error(
        `The key ${dataKey} of ${where} is not valid JSON. Nothing was written. Find out who changed it. To record again, remove the key, open the writes of the store, build the golden snapshot again, run record, close the writes and run verify.`,
        { cause: error },
      );
    }
  }
  return {
    async read() {
      const found = await call("GET");
      const text = found.data?.[dataKey];
      return { record: text && parsed(text), version: found };
    },
    async write(record, found) {
      const data = { ...found.data, [dataKey]: JSON.stringify(record) };
      await call("PUT", { body: JSON.stringify({ ...found, data }) });
    },
  };
}
