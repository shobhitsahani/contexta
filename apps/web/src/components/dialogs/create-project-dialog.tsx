"use client";

import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useUi } from "@/components/ui-context";
import { usePreferences } from "@/lib/preferences";

export function CreateProjectDialog() {
  const { createProjectOpen, setCreateProjectOpen } = useUi();
  const { preferences, update } = usePreferences();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");

  React.useEffect(() => {
    if (!createProjectOpen) {
      setName("");
      setDescription("");
    }
  }, [createProjectOpen]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const project = {
      id: `${Date.now()}`,
      name: trimmed,
      description: description.trim(),
      createdAt: new Date().toISOString(),
    };
    update({ projects: [project, ...preferences.projects] });
    setCreateProjectOpen(false);
    toast.success(`Project "${trimmed}" created.`);
  };

  return (
    <Dialog open={createProjectOpen} onOpenChange={setCreateProjectOpen}>
      <DialogContent className="max-w-md rounded-[14px]">
        <DialogHeader>
          <DialogTitle>Create project</DialogTitle>
          <DialogDescription className="sr-only">
            Create a project to keep related conversations together.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="create-project-name"
              className="block text-[13px] font-medium text-[var(--text)]"
            >
              Project name
            </label>
            <Input
              id="create-project-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="New project"
              autoFocus
              maxLength={80}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="create-project-description"
              className="block text-[13px] font-medium text-[var(--text)]"
            >
              Description (optional)
            </label>
            <textarea
              id="create-project-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={300}
              className="ring-focus w-full resize-none rounded-[8px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[13.5px] text-[var(--text)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <DialogFooter className="mt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCreateProjectOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              Create project
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
