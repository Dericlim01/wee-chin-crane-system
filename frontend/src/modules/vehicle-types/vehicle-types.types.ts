export type VehicleType = {
  code: string;
  name: string;
  hasLiftingCapacity: boolean;
  capacityUnit?: 'tonnes' | 'metres';
  variantLabel?: string;
  variantOptions?: string[];
  active: boolean;
  version: number;
};
export type VehicleTypeScreen =
  | { kind: 'list' }
  | { kind: 'create' }
  | { kind: 'edit'; code: string };
