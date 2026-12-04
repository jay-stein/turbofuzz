import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeIdName } from "../src/data/identifier.js";

test("names that are IDs read as IDs", () => {
  for (const name of ["id", "customer_id", "CustomerID", "order id", "uuid", "row_id", "productid", "zip", "phone"]) {
    assert.equal(looksLikeIdName(name), true, name);
  }
});

test("measurements whose names merely end in 'id' are not IDs", () => {
  for (const name of ["citric acid", "fixed acid", "amount paid", "is_valid", "humid", "lipid", "liquid volume", "hybrid", "thyroid"]) {
    assert.equal(looksLikeIdName(name), false, name);
  }
});
