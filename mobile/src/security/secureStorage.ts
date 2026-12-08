import * as SecureStore from "expo-secure-store";

const VAULT_ENCRYPTION_KEY = "vaultora.vault-encryption-key.v1";

export async function readVaultEncryptionKey(): Promise<string | null> {
  return SecureStore.getItemAsync(VAULT_ENCRYPTION_KEY);
}

export async function saveVaultEncryptionKey(keyMaterial: string): Promise<void> {
  if (!keyMaterial.trim()) {
    throw new Error("Vault encryption key material must not be empty.");
  }

  await SecureStore.setItemAsync(VAULT_ENCRYPTION_KEY, keyMaterial);
}

export async function deleteVaultEncryptionKey(): Promise<void> {
  await SecureStore.deleteItemAsync(VAULT_ENCRYPTION_KEY);
}
