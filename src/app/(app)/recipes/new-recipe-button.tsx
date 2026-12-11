"use client";

import { useState } from "react";
import { Coffee, GlassWater, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceTile } from "@/components/choice-tile";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { createRecipe } from "./actions";

export function NewRecipeButton() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" />
          New
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New recipe</DialogTitle>
          <DialogDescription>
            Choose a type. This is permanent — it can&apos;t be changed later.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <form action={createRecipe.bind(null, "brewed_coffee")}>
            <ChoiceTile
              type="submit"
              icon={<Coffee />}
              label="Brewed coffee"
              description="Method, dose, water, timed steps"
            />
          </form>
          <form action={createRecipe.bind(null, "specialty_drink")}>
            <ChoiceTile
              type="submit"
              icon={<GlassWater />}
              label="Specialty drink"
              description="Ingredients + prose steps"
            />
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
