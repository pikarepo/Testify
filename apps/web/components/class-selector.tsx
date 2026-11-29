"use client";

import { useClasses, useSemesters } from "app-frontend";
import { useLogout, useMe, useSelectClassroom } from "app-frontend";
import { GraduationCap } from "lucide-react";
import { useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/components/toast-provider";

/** Students pick their semester and class once, before they can start a test. */
export function ClassSelector() {
  const { data: profile } = useMe();
  const { data: semesters = [] } = useSemesters();
  const select = useSelectClassroom();
  const logout = useLogout();
  const { show } = useToast();
  const [semesterId, setSemesterId] = useState("");
  const [classId, setClassId] = useState("");

  const { data: classes = [] } = useClasses(semesterId || undefined);

  useEffect(() => {
    if (!semesterId && semesters.length > 0) setSemesterId(semesters[0]!.id);
  }, [semesters, semesterId]);

  useEffect(() => {
    setClassId("");
  }, [semesterId]);

  if (!profile || profile.role !== "student" || profile.classId || semesters.length === 0) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-background p-4">
      <div className="flex min-h-full items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-3 text-center">
            <Brand className="mx-auto" />
            <span className="mx-auto grid size-12 place-items-center rounded-xl bg-primary-soft text-primary">
              <GraduationCap className="size-6" />
            </span>
            <CardTitle>Choose your class</CardTitle>
            <CardDescription>
              Select your semester and class to unlock practice and graded tests.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Semester</span>
              <select
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                value={semesterId}
                onChange={(event) => setSemesterId(event.target.value)}
              >
                <option value="">Select a semester</option>
                {semesters.map((semester) => (
                  <option key={semester.id} value={semester.id}>
                    {semester.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium">Class</span>
              <select
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                value={classId}
                onChange={(event) => setClassId(event.target.value)}
                disabled={!semesterId}
              >
                <option value="">Select a class</option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.code})
                  </option>
                ))}
              </select>
            </label>

            {classes.length === 0 && semesterId && (
              <p className="text-xs text-muted-foreground">
                No classes are configured for this semester yet.
              </p>
            )}

            <Button
              className="w-full"
              disabled={!semesterId || !classId || select.isPending}
              onClick={() =>
                select.mutate(
                  { semesterId, classId },
                  {
                    onError: (error) =>
                      show(
                        error instanceof Error ? error.message : "Could not save your class.",
                        "error",
                      ),
                    onSuccess: () => show("Class saved. You are ready to start.", "success"),
                  },
                )
              }
            >
              Continue
            </Button>
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
            >
              Sign out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
