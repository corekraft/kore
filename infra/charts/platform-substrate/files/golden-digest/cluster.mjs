const dataKey = "digests.json";

export function openLedger({ api, token, namespace, name, fetch }) {
  const url = `${api}/api/v1/namespaces/${namespace}/configmaps/${name}`;
  const where = `the ConfigMap ${namespace}/${name}`;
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
        `The Kubernetes API answered ${response.status} to the ${verb} of ${where}. Check that the chart made the ConfigMap, the Role and the RoleBinding.`,
      );
    }
    return response.json();
  }
  return {
    async read() {
      const found = await call("GET");
      const text = found.data?.[dataKey];
      return { record: text && JSON.parse(text), version: found };
    },
    async write(record, found) {
      const data = { ...found.data, [dataKey]: JSON.stringify(record) };
      await call("PUT", { body: JSON.stringify({ ...found, data }) });
    },
  };
}
