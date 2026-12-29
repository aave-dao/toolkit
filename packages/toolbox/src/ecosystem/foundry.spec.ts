import { describe, expect, it } from "vitest";
import { diffFoundryStorageLayout, FoundryStorage } from "./foundry";

type Member = [label: string, type: string, slot: number, offset: number];

const CONFIG: Member[] = [
  ["requiredConfirmation", "t_uint8", 0, 0],
  ["validityTimestamp", "t_uint120", 0, 1],
];

// mapping(Kind => State) with enum Kind and State { Config config; Config[2] history; State[] children; }
function getLayout(config: Member[], astId = 1): FoundryStorage {
  const configId = `t_struct(Config)${astId}_storage`;
  const historyId = `t_array(${configId})2_storage`;
  const stateId = `t_struct(State)${astId + 1}_storage`;
  const childrenId = `t_array(${stateId})dyn_storage`;
  const kindId = `t_enum(Kind)${astId + 2}`;
  const mappingId = `t_mapping(${kindId},${stateId})`;
  const contract = "src/Test.sol:Test";
  const toMembers = (members: Member[]) =>
    members.map(([label, type, slot, offset]) => ({
      astId: `${astId}`,
      contract,
      label,
      type,
      slot,
      offset,
    }));
  const uint = (bits: number) => ({
    encoding: "inplace",
    label: `uint${bits}`,
    numberOfBytes: bits / 8,
  });
  return {
    storage: [
      {
        astId: `${astId}`,
        contract,
        label: "_states",
        offset: 0,
        slot: 0,
        type: mappingId,
      },
    ],
    types: {
      t_uint8: uint(8),
      t_uint120: uint(120),
      t_uint128: uint(128),
      [kindId]: { encoding: "inplace", label: "enum Kind", numberOfBytes: 1 },
      [configId]: {
        encoding: "inplace",
        label: "struct Config",
        numberOfBytes: 32,
        members: toMembers(config),
      },
      [historyId]: {
        encoding: "inplace",
        label: "struct Config[2]",
        numberOfBytes: 64,
        base: configId,
      },
      [stateId]: {
        encoding: "inplace",
        label: "struct State",
        numberOfBytes: 128,
        members: toMembers([
          ["config", configId, 0, 0],
          ["history", historyId, 1, 0],
          ["children", childrenId, 3, 0],
        ]),
      },
      [childrenId]: {
        encoding: "dynamic_array",
        label: "struct State[]",
        numberOfBytes: 32,
        base: stateId,
      },
      [mappingId]: {
        encoding: "mapping",
        label: "mapping(enum Kind => struct State)",
        numberOfBytes: 32,
        key: kindId,
        value: stateId,
      },
    },
  };
}

describe("ecosystem:foundry", () => {
  it("diffFoundryStorageLayout should ignore type ids changing between builds", () => {
    expect(
      diffFoundryStorageLayout(getLayout(CONFIG, 1), getLayout(CONFIG, 100)),
    ).not.toContain("@@");
  });

  it("diffFoundryStorageLayout should show a field added in the spare space of a nested struct", () => {
    const diff = diffFoundryStorageLayout(
      getLayout(CONFIG),
      getLayout([...CONFIG, ["added", "t_uint128", 0, 16]]),
    );
    // once in `config` and once in `history`
    expect(diff.match(/^\+.*"label": "added"/gm)).toHaveLength(2);
  });

  it("diffFoundryStorageLayout should show reordered fields of a nested struct", () => {
    const diff = diffFoundryStorageLayout(
      getLayout(CONFIG),
      getLayout([
        ["validityTimestamp", "t_uint120", 0, 0],
        ["requiredConfirmation", "t_uint8", 0, 15],
      ]),
    );
    expect(diff).toMatch(/^\+.*"offset": 15/m);
  });
});
