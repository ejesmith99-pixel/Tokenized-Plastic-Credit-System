import { describe, it, expect, beforeEach } from "vitest";
import { uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_AMOUNT = 101;
const ERR_INVALID_PROJECT_ID = 102;
const ERR_INSUFFICIENT_FUNDS = 103;
const ERR_AUTHORITY_NOT_VERIFIED = 109;
const ERR_INVALID_MIN_AMOUNT = 110;
const ERR_INVALID_MAX_AMOUNT = 111;
const ERR_MAX_OFFSETS_EXCEEDED = 114;
const ERR_INVALID_OFFSET_TYPE = 115;
const ERR_INVALID_FEE_RATE = 116;
const ERR_INVALID_LOCATION = 118;
const ERR_INVALID_CURRENCY = 119;
const ERR_INVALID_UPDATE_PARAM = 113;

interface Offset {
  user: string;
  amount: number;
  projectId: number;
  timestamp: number;
  offsetType: string;
  feePaid: number;
  location: string;
  currency: string;
  status: boolean;
}

interface OffsetUpdate {
  updateAmount: number;
  updateProjectId: number;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class OffsetManagerMock {
  state: {
    nextOffsetId: number;
    maxOffsets: number;
    creditPrice: number;
    authorityContract: string | null;
    feeRate: number;
    minAmount: number;
    maxAmount: number;
    offsets: Map<number, Offset>;
    offsetUpdates: Map<number, OffsetUpdate>;
    offsetsByUser: Map<string, number[]>;
  } = {
    nextOffsetId: 0,
    maxOffsets: 10000,
    creditPrice: 100,
    authorityContract: null,
    feeRate: 5,
    minAmount: 1,
    maxAmount: 1000000,
    offsets: new Map(),
    offsetUpdates: new Map(),
    offsetsByUser: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  balances: Map<string, number> = new Map([["ST1TEST", 1000000]]);
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];
  mintCalls: Array<{ amount: number; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextOffsetId: 0,
      maxOffsets: 10000,
      creditPrice: 100,
      authorityContract: null,
      feeRate: 5,
      minAmount: 1,
      maxAmount: 1000000,
      offsets: new Map(),
      offsetUpdates: new Map(),
      offsetsByUser: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.balances = new Map([["ST1TEST", 1000000]]);
    this.stxTransfers = [];
    this.mintCalls = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setCreditPrice(newPrice: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    if (newPrice <= 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    this.state.creditPrice = newPrice;
    return { ok: true, value: true };
  }

  setFeeRate(newRate: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    if (newRate > 10) return { ok: false, value: ERR_INVALID_FEE_RATE };
    this.state.feeRate = newRate;
    return { ok: true, value: true };
  }

  setMinAmount(newMin: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    if (newMin <= 0) return { ok: false, value: ERR_INVALID_MIN_AMOUNT };
    this.state.minAmount = newMin;
    return { ok: true, value: true };
  }

  setMaxAmount(newMax: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    if (newMax <= this.state.minAmount) return { ok: false, value: ERR_INVALID_MAX_AMOUNT };
    this.state.maxAmount = newMax;
    return { ok: true, value: true };
  }

  purchaseCredits(
    amount: number,
    projectId: number,
    offsetType: string,
    location: string,
    currency: string
  ): Result<number> {
    if (this.state.nextOffsetId >= this.state.maxOffsets) return { ok: false, value: ERR_MAX_OFFSETS_EXCEEDED };
    if (amount < this.state.minAmount || amount > this.state.maxAmount) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (projectId <= 0) return { ok: false, value: ERR_INVALID_PROJECT_ID };
    if (!["plastic", "carbon", "waste"].includes(offsetType)) return { ok: false, value: ERR_INVALID_OFFSET_TYPE };
    if (!location || location.length > 100) return { ok: false, value: ERR_INVALID_LOCATION };
    if (!["STX", "USD", "BTC"].includes(currency)) return { ok: false, value: ERR_INVALID_CURRENCY };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    const totalCost = amount * this.state.creditPrice;
    const fee = (totalCost * this.state.feeRate) / 100;
    const netAmount = totalCost - fee;
    const balance = this.balances.get(this.caller) || 0;
    if (balance < totalCost) return { ok: false, value: ERR_INSUFFICIENT_FUNDS };
    this.balances.set(this.caller, balance - totalCost);
    this.stxTransfers.push({ amount: fee, from: this.caller, to: this.state.authorityContract });
    this.stxTransfers.push({ amount: netAmount, from: this.caller, to: "pool" });
    this.mintCalls.push({ amount, to: this.caller });
    const id = this.state.nextOffsetId;
    const offset: Offset = {
      user: this.caller,
      amount,
      projectId,
      timestamp: this.blockHeight,
      offsetType,
      feePaid: fee,
      location,
      currency,
      status: true,
    };
    this.state.offsets.set(id, offset);
    const userOffsets = this.state.offsetsByUser.get(this.caller) || [];
    userOffsets.push(id);
    this.state.offsetsByUser.set(this.caller, userOffsets);
    this.state.nextOffsetId++;
    return { ok: true, value: id };
  }

  getOffset(id: number): Offset | undefined {
    return this.state.offsets.get(id);
  }

  updateOffset(id: number, updateAmount: number, updateProjectId: number): Result<boolean> {
    const offset = this.state.offsets.get(id);
    if (!offset) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (offset.user !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (updateAmount < this.state.minAmount || updateAmount > this.state.maxAmount) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (updateProjectId <= 0) return { ok: false, value: ERR_INVALID_PROJECT_ID };
    const updated: Offset = {
      ...offset,
      amount: updateAmount,
      projectId: updateProjectId,
      timestamp: this.blockHeight,
    };
    this.state.offsets.set(id, updated);
    this.state.offsetUpdates.set(id, {
      updateAmount,
      updateProjectId,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getOffsetCount(): Result<number> {
    return { ok: true, value: this.state.nextOffsetId };
  }

  verifyOffset(id: number): Result<boolean> {
    const offset = this.state.offsets.get(id);
    if (!offset) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    return { ok: true, value: offset.status };
  }
}

describe("OffsetManager", () => {
  let contract: OffsetManagerMock;

  beforeEach(() => {
    contract = new OffsetManagerMock();
    contract.reset();
  });

  it("purchases credits successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.purchaseCredits(100, 1, "plastic", "OceanX", "STX");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const offset = contract.getOffset(0);
    expect(offset?.amount).toBe(100);
    expect(offset?.projectId).toBe(1);
    expect(offset?.offsetType).toBe("plastic");
    expect(offset?.location).toBe("OceanX");
    expect(offset?.currency).toBe("STX");
    expect(offset?.feePaid).toBe(500);
    expect(contract.stxTransfers).toEqual([
      { amount: 500, from: "ST1TEST", to: "ST2TEST" },
      { amount: 9500, from: "ST1TEST", to: "pool" },
    ]);
    expect(contract.mintCalls).toEqual([{ amount: 100, to: "ST1TEST" }]);
    expect(contract.balances.get("ST1TEST")).toBe(1000000 - 10000);
  });

  it("rejects purchase with invalid amount", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.purchaseCredits(0, 1, "plastic", "OceanX", "STX");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AMOUNT);
  });

  it("rejects purchase without authority", () => {
    const result = contract.purchaseCredits(100, 1, "plastic", "OceanX", "STX");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects purchase with insufficient funds", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.balances.set("ST1TEST", 9999);
    const result = contract.purchaseCredits(100, 1, "plastic", "OceanX", "STX");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INSUFFICIENT_FUNDS);
  });

  it("updates offset successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.purchaseCredits(100, 1, "plastic", "OceanX", "STX");
    const result = contract.updateOffset(0, 200, 2);
    expect(result.ok).toBe(true);
    const offset = contract.getOffset(0);
    expect(offset?.amount).toBe(200);
    expect(offset?.projectId).toBe(2);
    const update = contract.state.offsetUpdates.get(0);
    expect(update?.updateAmount).toBe(200);
    expect(update?.updateProjectId).toBe(2);
  });

  it("rejects update by non-owner", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.purchaseCredits(100, 1, "plastic", "OceanX", "STX");
    contract.caller = "ST3FAKE";
    const result = contract.updateOffset(0, 200, 2);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets credit price successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setCreditPrice(200);
    expect(result.ok).toBe(true);
    expect(contract.state.creditPrice).toBe(200);
  });

  it("sets fee rate successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setFeeRate(10);
    expect(result.ok).toBe(true);
    expect(contract.state.feeRate).toBe(10);
  });

  it("gets offset count correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.purchaseCredits(100, 1, "plastic", "OceanX", "STX");
    contract.purchaseCredits(200, 2, "carbon", "ForestY", "USD");
    const result = contract.getOffsetCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("verifies offset correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.purchaseCredits(100, 1, "plastic", "OceanX", "STX");
    const result = contract.verifyOffset(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.verifyOffset(99);
    expect(result2.ok).toBe(false);
  });

  it("rejects max offsets exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxOffsets = 1;
    contract.purchaseCredits(100, 1, "plastic", "OceanX", "STX");
    const result = contract.purchaseCredits(200, 2, "carbon", "ForestY", "USD");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_OFFSETS_EXCEEDED);
  });

  it("uses Clarity types for parameters", () => {
    const amount = uintCV(100);
    const projectId = uintCV(1);
    expect(amount.value).toEqual(BigInt(100));
    expect(projectId.value).toEqual(BigInt(1));
  });
});