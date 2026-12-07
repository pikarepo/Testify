"use client";

import {
  useAdminUsers,
  useClasses,
  useUpdateUser,
} from "app-frontend";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { inputClass, Row, useAdminAction } from "./admin-shared";

export function EnrollmentPanel() {
  const { data: users = [] } = useAdminUsers();
  const { data: classes = [] } = useClasses();
  const [classId, setClassId] = useState("");
  const [studentId, setStudentId] = useState("");
  const action = useAdminAction();
  const updateUser = useUpdateUser();

  const selectedClass = classes.find((item) => item.id === classId);
  const students = users.filter((user) => user.role === "student");
  const enrolled = students.filter((user) => user.classId === classId);
  const available = students.filter((user) => user.classId !== classId);
  const className = (id?: string | null) =>
    id ? (classes.find((item) => item.id === id)?.name ?? "another class") : "no class";

  const patchClassroom = (user: (typeof students)[number], nextClassId: string) => {
    updateUser.mutate(
      {
        id: user.id,
        patch: {
          classId: nextClassId || null,
          semesterId: nextClassId ? (selectedClass?.semesterId ?? null) : null,
        },
      },
      {
        onError: action.fail,
        onSuccess: () =>
          action.done(nextClassId ? `${user.fullName || user.email} enrolled.` : "Student removed from class."),
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Enroll students in a class</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <select
          className={inputClass}
          value={classId}
          onChange={(event) => {
            setClassId(event.target.value);
            setStudentId("");
          }}
        >
          <option value="">Select class / section</option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        {classId ? (
          <>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const student = students.find((item) => item.id === studentId);
                if (!student) {
                  action.fail(new Error("Choose a student first."));
                  return;
                }
                patchClassroom(student, classId);
                setStudentId("");
              }}
            >
              <select
                className={inputClass}
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
                required
              >
                <option value="">Choose a student</option>
                {available.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.fullName || student.email} (currently in {className(student.classId)})
                  </option>
                ))}
              </select>
              <Button type="submit" disabled={!studentId}>
                <Plus /> Enroll student
              </Button>
            </form>

            <div className="space-y-2">
              <p className="text-sm font-medium text-muted-foreground">
                Enrolled students ({enrolled.length})
              </p>
              {enrolled.map((student) => (
                <Row key={student.id}>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{student.fullName || student.email}</p>
                    <p className="text-sm text-muted-foreground">{student.email}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => patchClassroom(student, "")}
                  >
                    Remove from class
                  </Button>
                </Row>
              ))}
              {enrolled.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No students enrolled in this class yet.
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Select a class to enroll or remove students. Students must belong to a class before
            they can start assigned quizzes.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
