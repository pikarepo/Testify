'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  authService,
  catalogService,
  useAdminUsers,
  useBlockedUsers,
  useCatalogMutation,
  useClasses,
  useSemesters,
  useUpdateUser,
} from 'app-frontend';
import type { ClassRoom } from 'app-shared';
import { Pencil, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fieldInput, InlineEditor, inputClass, Row, useAdminAction } from './admin-shared';

export function UsersPanel() {
  const queryClient = useQueryClient();
  const { data: users = [] } = useAdminUsers();
  const { data: blocked = [] } = useBlockedUsers();
  const { data: classes = [] } = useClasses();
  const { data: semesters = [] } = useSemesters();
  const [editing, setEditing] = useState<string | null>(null);
  const action = useAdminAction();

  const updateUser = useUpdateUser();
  const setBlocked = useCatalogMutation((input: { userId: string; blocked: boolean }) =>
    catalogService.setBlocked(input.userId, input.blocked),
  );
  const classNames = new Map(classes.map((item) => [item.id, item.name]));

  return (
    <Card>
      <CardHeader>
        <CardTitle>User management</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {users.map((user) => {
          const isBlocked = blocked.includes(user.id);
          if (editing === user.id) {
            return (
              <div
                key={user.id}
                className="space-y-2 rounded-lg border border-primary/30 bg-primary-soft/30 p-3"
              >
                <p className="text-sm text-muted-foreground">{user.email}</p>
                <InlineEditor
                  fields={[
                    { name: 'fullName', label: 'Full name' },
                    {
                      name: 'role',
                      label: 'Role',
                      options: [
                        { value: 'student', label: 'Student' },
                        { value: 'admin', label: 'Admin' },
                      ],
                    },
                    {
                      name: 'semesterId',
                      label: 'Semester',
                      options: [
                        { value: '', label: 'No semester' },
                        ...semesters.map((item) => ({ value: item.id, label: item.name })),
                      ],
                    },
                    {
                      name: 'classId',
                      label: 'Class',
                      options: [
                        { value: '', label: 'No class' },
                        ...classes.map((item) => ({ value: item.id, label: item.name })),
                      ],
                    },
                  ]}
                  initial={{
                    fullName: user.fullName,
                    role: user.role,
                    semesterId: user.semesterId ?? '',
                    classId: user.classId ?? '',
                  }}
                  onSave={(values) =>
                    updateUser.mutate(
                      {
                        id: user.id,
                        patch: {
                          fullName: values.fullName,
                          role: values.role as 'student' | 'admin',
                          semesterId: values.semesterId || null,
                          classId: values.classId || null,
                        },
                      },
                      {
                        onError: (error) => action.fail(error),
                        onSuccess: () => {
                          setEditing(null);
                          action.done('User updated.');
                        },
                      },
                    )
                  }
                  onCancel={() => setEditing(null)}
                />
              </div>
            );
          }
          return (
            <Row key={user.id}>
              <div>
                <p className="text-sm font-medium">{user.fullName}</p>
                <p className="text-sm text-muted-foreground">
                  {user.email} · {user.role}
                  {user.classId ? ` · ${classNames.get(user.classId) ?? 'class'}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={isBlocked ? 'outline' : 'destructive'}
                  onClick={() =>
                    setBlocked.mutate(
                      { userId: user.id, blocked: !isBlocked },
                      {
                        onError: action.fail,
                        onSuccess: () =>
                          action.done(isBlocked ? 'User unblocked.' : 'User blocked.'),
                      },
                    )
                  }
                >
                  {isBlocked ? 'Unblock' : 'Block'}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={async () => {
                    if (
                      !window.confirm(
                        `Delete user ${user.fullName || user.email}? This removes their account and cannot be undone.`,
                      )
                    )
                      return;
                    try {
                      await authService.deleteUser(user.id);
                      action.done('User deleted.');
                      await queryClient.invalidateQueries({ queryKey: ['auth', 'users'] });
                    } catch (error) {
                      action.fail(error);
                    }
                  }}
                >
                  <Trash2 /> Delete
                </Button>
                <Button size="icon" variant="ghost" onClick={() => setEditing(user.id)}>
                  <Pencil className="size-4" />
                </Button>
              </div>
            </Row>
          );
        })}
        {users.length === 0 && <p className="text-sm text-muted-foreground">No users found.</p>}
      </CardContent>
    </Card>
  );
}
