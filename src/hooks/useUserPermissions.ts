import { useQuery } from '@apollo/client';
import { useAuth } from './useAuth';
import {
  GET_SUPPORT_PERMISSIONS,
  GET_USERS_BY_BRANCH_LIGHT,
} from '../graphql/queries';
import { getEffectivePermissions } from '../constants/rolePermissions';

/**
 * Permisos efectivos del usuario: customPermissions reemplaza al rol si no está vacío.
 * ADMIN pasa hasPermission para cualquier código.
 */
export function useUserPermissions() {
  const { user, companyData } = useAuth();
  const branchId = companyData?.branch?.id;

  const { data: usersData } = useQuery(GET_USERS_BY_BRANCH_LIGHT, {
    variables: { branchId: branchId!, includeInactive: false },
    skip: !branchId || !user?.id,
    fetchPolicy: 'network-only',
  });

  // Soporte: el backend calcula los permisos según la elevación vigente.
  const { data: supportData } = useQuery(GET_SUPPORT_PERMISSIONS, {
    skip: !user?.isSupport,
    fetchPolicy: 'cache-first',
  });

  const users = usersData?.usersByBranch || [];
  const currentUserData = users.find((u: { id: string }) => String(u.id) === String(user?.id));

  const customPermissions: string[] = Array.isArray(currentUserData?.customPermissions)
    ? currentUserData.customPermissions
    : [];

  const role = (user?.role || '').toUpperCase();
  const supportPermissions: string[] =
    supportData?.currentUser?.effectivePermissions || [];
  const supportElevationExpiresAt: string | null =
    supportData?.currentUser?.supportElevationExpiresAt ?? null;
  const isSupportElevated =
    !!supportElevationExpiresAt &&
    new Date(supportElevationExpiresAt).getTime() > Date.now();

  const effectivePermissions = user?.isSupport
    ? supportPermissions
    : role === 'ADMIN'
      ? []
      : getEffectivePermissions(role, currentUserData?.customPermissions);

  const hasPermission = (code: string): boolean => {
    if (!user) return false;
    if (user.isSupport) return supportPermissions.includes(code);
    // Admin siempre tiene todos los permisos
    if (role === 'ADMIN') return true;
    return effectivePermissions.includes(code);
  };

  return {
    hasPermission,
    effectivePermissions,
    customPermissions,
    isSupportElevated,
  };
}
